'use strict'

const Room = use('App/Models/Room');
const RoomTurnAction = use('App/Models/RoomTurnAction');
const RoomUnloadedCard = use('App/Models/RoomUnloadedCard');

const { broadcastRoomNew, broadcastRoomUpdate } = require("../../utils/socket.utils");

const { findUser } = require('../../db/user')
const {
  createRoom,
  findRoomUser,
  getLastTurn,
  selectRoom,
  selectUsers,
} = require('../../db/room')
const { login, registerUser } = require('../../utils/auth.utils')
const {
  assignCardsToPlayerFromDeck,
  assignLastSpentCard,
  getMyUserFromRoom,
  handleBlackJackCards,
  handlePlayerDrawAction,
  hideUserVisibleCard,
  playerHasPrisonOrDynamite,
  startGame
} = require('../../utils/player.utils')
const { takeRandomCardFromUser, createUnloadedCards } = require('../../utils/card.utils')
const { assignRoomTurnToNextPlayer, createRoomDeck, takeCardsFromDeck, handleRoomStateSet, resetRoom, selectRoomsAndCleanup } = require('../../utils/room.utils')

class RoomController {
  async create({ request, response, auth }) {
    const data = request.only(['name', 'inviteOnly', 'username', 'password', 'code'])
    const { username, password } = data

    if (!username || !username.trim()) {
      return response.forbidden('Username is required');
    }

    if (username.length > 20) {
      return response.forbidden('Please choose a shorter username');
    }

    try {
      if (data.code) {
        const hasRoom = await Room.query().where('code', data.code).first()
        if (hasRoom) {
          return response.forbidden('Another room is using that code')
        }
      }

      const [userWithToken, user] = await registerUser({ username, password }, auth)
      const result = await createRoom(data, user)

      user.roomId = result.id
      await user.save()

      createRoomDeck(result.id)
      broadcastRoomNew(result.id);

      return response.created({ room: result, user: userWithToken })
    } catch (e) {
      console.log(e)
    }
  }

  async selectAll({ request, response, params }) {
    try {
      const rooms = await selectRoomsAndCleanup();

      return rooms
    } catch (e) {
      console.error(e)
    }
  }

  async select({ request, response, auth, params }) {
    try {
      const roomId = params.id
      const user = await findUser(auth.user.id);

      if (user.isDisconnected) {
        user.isDisconnected = false
        await user.save()
        broadcastRoomUpdate(roomId)
      }

      const room = await selectRoom(params.id, auth.user.id);

      return response.ok(room);
    } catch (e) {
      return response.forbidden(e.message)
    }
  }

  async join({ request, response, params, auth }) {
    try {
      const { roomId, link, username, password, code, spectate } = request.only(['roomId', 'link', 'username', 'password', 'code', 'spectate'])

      if (!username || !username.trim()) {
        return response.forbidden('Username is required');
      }

      if (username.length > 20) {
        return response.forbidden('Please choose a shorter username');
      }

      let room
      if (roomId) {
        room = await Room.find(roomId)
      } else if (link) {
        room = await Room.query().where('link', link).first()
      } else if (code) {
        room = await Room.query().where('code', code).first()
      }

      if (!room) {
        return response.forbidden('The room doesn\'t exist');
      }

      const data = { username, password }
      if (spectate) {
        data.isSpectating = true
      }

      const hasUser = await findRoomUser(data.username, room.id)
      let user
      let userWithToken

      if (!hasUser) {
        if (!spectate) {
          const users = await selectUsers(room.id);
          if (users.length >= 7) {
            return response.forbidden('Room is full')
          }

          if (room.state !== '0') {
            return response.forbidden('Cannot join the room');
          }
        }

        [userWithToken, user] = await registerUser(data, auth)
        user.roomId = room.id
        await user.save()
      } else {
        try {
          userWithToken = await login(data, auth, hasUser.id);
        } catch (e) {
          console.error(e)
          throw new Error('Bad credentials')
        }
      }

      const result = await selectRoom(room.id, userWithToken.id)
      broadcastRoomUpdate(room.id)
      broadcastRoomNew(room.id)

      return response.created({ room: result, user: userWithToken })

    } catch (e) {
      console.error(e)
      return response.forbidden(e.message);
    }
  }

  async start({ request, response, auth, params }) {
    const users = await selectUsers(params.id);

    if (users.length < 3) {
      return response.forbidden('Not enough players')
    }

    const room = await Room.find(params.id)
    if (room.userId !== auth.user.id) {
      return response.forbidden('Not admin')
    }

    try {
      await startGame({ users, room })

      const result = await selectRoom(params.id, auth.user.id)
      broadcastRoomUpdate(params.id, room, 'room:start')
      broadcastRoomNew(result.id);

      return response.ok(result);
    } catch (e) {
      console.error(e)
      throw e
    }
  }

  async restart({ response, auth, params }) {
    const roomId = params.id
    try {
      const room = await Room.find(roomId)
      if (room.userId !== auth.user.id) {
        throw new Error('Not admin')
      }
      if (room.state !== '2') {
        throw new Error('Cannot restart unfinished room')
      }

      const users = await resetRoom(roomId)

      await startGame({ users: users.toJSON(), room })

      const result = await selectRoom(params.id, auth.user.id)
      broadcastRoomUpdate(params.id, room, 'room:update')

      return response.ok(result);
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }

  async draw({ request, response, auth, params }) {
    const data = request.only(['userId', 'drawSpentCard'])
    let targetUserId = data.userId
    const { drawSpentCard } = data

    const roomId = params.id
    const userId = auth.user.id

    try {
      const lastTurnPromise = getLastTurn(roomId)
      const roomDataPromise = selectRoom(params.id, userId, { doCleanup: false })
      const [lastTurn, roomData] = await Promise.all([lastTurnPromise, roomDataPromise])

      const lastTurnData = roomData.turns[roomData.turns.length - 1]
      if (lastTurnData.userId !== userId) {
        return response.forbidden('Not your turn')
      } else if (lastTurnData.isStarted) {
        return response.forbidden('Not allowed to draw more')
      } else {
        const hasPrison = playerHasPrisonOrDynamite({ roomData, userId })
        if (hasPrison) {
          throw new Error('You have prison or dynamite')
        }
      }

      const unloadedCards = await RoomUnloadedCard.query().where('roomId', roomId).fetch()
      if (unloadedCards.toJSON().length) {
        throw new Error('Take the unloaded card(s) first')
      }

      const myUser = getMyUserFromRoom(roomData, userId)
      console.log('My user:', myUser.character)

      let numberOfCardsToTake = 2
      const promises = []

      if (drawSpentCard) {
        if (myUser.character.name !== 'pedro_ramirez') {
          return response.forbidden('Cannot draw spent card')
        } else {
          console.log('Taking 1 card from spent cards')
          numberOfCardsToTake = 1
          promises.push(assignLastSpentCard({ userId, roomId }))
        }
      }

      lastTurn.isStarted = true
      if (myUser.character.name !== 'jesse_jones') {
        targetUserId = null
      }

      switch (myUser.character.name) {
        case 'jesse_jones':
          if (targetUserId) {
            console.log('Take first card from user', targetUserId)
            numberOfCardsToTake = 1
            await takeRandomCardFromUser(userId, targetUserId)
          }
          promises.push(assignCardsToPlayerFromDeck({ userId, roomId, count: numberOfCardsToTake }))
          break
        case 'black_jack': // takes 2 cards, second is visible, if red takes 1 more
          const takenCards = await assignCardsToPlayerFromDeck({
            userId,
            roomId,
            count: numberOfCardsToTake,
            showSecond: true
          })
          await handleBlackJackCards({ cards: takenCards, userId, roomId })
          new Promise(() => {
            setTimeout(async () => {
              await hideUserVisibleCard(userId)

              const result = await selectRoom(params.id, auth.user.id)
              broadcastRoomUpdate(params.id)
            }, 5000)
          })

          break
        case 'kit_carlson':
          const cards = await takeCardsFromDeck(roomId, 3)

          promises.push(createUnloadedCards(cards, false, userId))
          promises.push(RoomTurnAction.create({
            roomId,
            turnId: lastTurnData.id,
            userId,
            cardName: 'kit_carlson',
            focusedUserId: userId,
            hidden: true
          }))
          break

        default:
          promises.push(assignCardsToPlayerFromDeck({ userId, roomId, count: numberOfCardsToTake }))
          break
      }

      promises.push(lastTurn.save())
      if (myUser.character.name !== 'kit_carlson') {
        promises.push(handlePlayerDrawAction({ roomId, turnId: lastTurn.id, userId, targetUserId }))
      }

      await Promise.all(promises)

      const result = await selectRoom(params.id, auth.user.id)
      broadcastRoomUpdate(params.id)

      return response.ok(result);
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }
}

module.exports = RoomController
