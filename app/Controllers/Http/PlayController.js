'use strict'

const { broadcastRoomUpdate } = require("../../utils/socket.utils");

const ACTION_TYPE = require('../../const/action')

const User = use('App/Models/User');
const Room = use('App/Models/Room');
const RoomUnloadedCard = use('App/Models/RoomUnloadedCard');
const RoomTurnAction = use('App/Models/RoomTurnAction');
const RoomActionReaction = use('App/Models/RoomActionReaction');

const {
  getTurnAction,
  selectRoom,
  getPlayedReaction,
} = require('../../db/room')
const { getUserCards, getUserWithCards } = require('../../db/user')
const {
  discardCard,
  handleEquipCard,
  drawLuckyToUnloaded,
  handleCardSpend,
  handleCardTakeConsequence,
  handleElGringoTakeCard,
  playBang,
  playBangInDuel,
  playBirra,
  playCardReaction,
  playDuel,
  playCatBalou,
  playDiligenzaOrWellsFargo,
  playEmporio,
  playIndiansOrGatling,
  playMancato,
  playPanico,
  playPrigione,
  playSaloon,
  useCardVerification,
  verifyUserCanReact
} = require('../../utils/card.utils')
const {
  assignRoomTurnToNextPlayer,
  assignFocusedUserToNextPlayer,
  getNextPlayerInRoom,
  handleUserTurn
} = require('../../utils/room.utils')
const { getUserCharatcter, damagePlayer, handlePlayerDiscardHeal, handleUserDeath } = require('../../utils/player.utils')
const { setUserDisconnected } = require('../../utils/heartbeat.utils')

class PlayController {
  async playCard({ request, response, auth, params }) {
    const roomId = params.id
    const userId = auth.user.id
    const data = request.only(['cardId', 'targetUserId', 'targetCardId'])
    const { cardId, targetUserId, targetCardId } = data

    // values for final action
    let finalTargetCardId = targetCardId
    let finalTargetUserId = targetUserId
    let cardNameAs = null
    let focusedUserId = null

    try {
      const { userCard, lastTurnData } = await useCardVerification(roomId, userId, { cardId })

      if (targetUserId) {
        const targetUser = await User.find(targetUserId)
        if (targetUser.lives <= 0) {
          throw new Error('Cannot attack dead player')
        }
      }

      const { details } = userCard.toJSON().card

      if (userCard.isEquipped && details.isGun) {
        throw new Error('Cannot play equipped gun')
      }
      if (details.isEquippable && !details.requiresTarget) {
        await handleEquipCard({ userCard, roomId })
      } else {
        console.log('Playing card', details.name)
        switch (details.name) {
          case 'bang': {
            await playBang({
              userCard,
              targetId: targetUserId,
              turnData: lastTurnData
            })
            focusedUserId = targetUserId
            break
          }

          case 'birra': {
            await playBirra({
              userCard,
              turnData: lastTurnData
            })
            break
          }

          case 'cat_balou': {
            finalTargetUserId = await playCatBalou({
              userCard,
              targetCardId,
              turnData: lastTurnData
            })
            finalTargetCardId = null
            break
          }

          case 'diligenza': {
            await playDiligenzaOrWellsFargo({
              userCard,
              turnData: lastTurnData,
              count: 2
            })
            break
          }

          case 'duello': {
            await playDuel({
              userCard,
              targetUserId,
              turnData: lastTurnData
            })
            focusedUserId = targetUserId
            break
          }

          case 'emporio': {
            await playEmporio({
              userCard,
              turnData: lastTurnData
            })
            focusedUserId = userId
            break
          }

          case 'indiani':
          case 'gatling': {
            await playIndiansOrGatling({
              userCard,
              turnData: lastTurnData
            })
            focusedUserId = await getNextPlayerInRoom({ roomId: lastTurnData.roomId, userId })
            break
          }

          case 'mancato': {
            const user = await getUserCharatcter(userId)
            if (user.character.name !== 'calamity_janet') {
              throw new Error('Cannot play mancato')
            }

            await playBang({
              userCard,
              targetId: targetUserId,
              turnData: lastTurnData
            })
            focusedUserId = targetUserId
            cardNameAs = 'bang'
            break
          }

          case 'panico': {
            finalTargetUserId = await playPanico({
              userCard,
              turnData: lastTurnData,
              targetCardId
            })
            finalTargetCardId = null
            break
          }

          case 'prigione': {
            await playPrigione({
              userCard,
              targetUserId,
              turnData: lastTurnData
            })
            break
          }

          case 'saloon': {
            await playSaloon({
              userCard,
              turnData: lastTurnData
            })
            break
          }

          case 'wells_fargo': {
            await playDiligenzaOrWellsFargo({
              userCard,
              turnData: lastTurnData,
              count: 3
            })
            break
          }

          default:
            console.error('No card found')
            break
        }
      }

      const promises = []

      promises.push(
        RoomTurnAction.create({
          roomId,
          targetUserId: finalTargetUserId,
          focusedUserId,
          takenCardId: finalTargetCardId,
          turnId: lastTurnData.id,
          userId,
          activeCardId: details.id,
          cardName: details.name,
          cardNameAs: cardNameAs || details.name
        })
      )

      // TODO promise for spend card? probably always

      promises.push(User.query().where('id', userId).update({ isDisconnected: false }))

      await Promise.all(promises)

      const result = await selectRoom(params.id, auth.user.id)

      broadcastRoomUpdate(params.id)

      return response.ok(result);
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }

  async drawLucky({ response, auth, params }) {
    const roomId = params.id
    const cardId = params.cardId
    const userId = auth.user.id

    try {
      const validation = {
        verifyTurn: false,
        verifyFocused: false,
        isStarted: null,
        cardId
      }
      if (!cardId) { // we're drawing without card - only Jourdonnais can do that
        validation.userCharacter = 'jourdonnais'
      }
      const { lastTurnData, user, userCard } = await useCardVerification(roomId, userId, validation)

      const lastAction = lastTurnData.actions[lastTurnData.actions.length - 1]

      const cardName = cardId ? userCard.toJSON().card.details.name : 'Unknown';
      console.log(`Playing ${cardName} lucky card`)

      let actionId = lastAction ? lastAction.id : null

      switch (cardName) {
        case 'prigione':
        case 'dinamite':
          if (lastTurnData.isStarted || lastTurnData.userId !== userId) {
            throw new Error('Not your turn')
          }

          if (cardName === 'prigione') {
            const cards = await getUserCards(userId)
            const hasDynamite = cards.toJSON().find(c => c.card.details.name === 'dinamite' && c.isEquipped)

            if (hasDynamite) {
              throw new Error('Must draw dynamite first')
            }
          }

          const result = await RoomTurnAction.create({
            roomId,
            turnId: lastTurnData.id,
            userId,
            activeCardId: userCard.toJSON().card.details.id,
            cardName,
            focusedUserId: userId,
            action: ACTION_TYPE.DRAW
          })
          actionId = result.id

          break
        case 'Unknown': // Jourdonnais
        case 'barile':
          if (lastAction.focusedUserId !== userId) {
            throw new Error('Not your turn')
          }

          const attackedCardName = lastAction.cardNameAs || lastAction.cardName
          if (attackedCardName !== 'gatling' && attackedCardName !== 'bang') {
            throw new Error('Cannot draw barile')
          }

          const hasAlreadyPlayed = await getPlayedReaction({ actionId: lastAction.id, cardName, userId })
          if (hasAlreadyPlayed) {
            throw new Error('Cannot play the same card')
          }

          await RoomActionReaction.create({
            actionId: lastAction.id,
            userId,
            cardName,
            action: ACTION_TYPE.DRAW
          })

          break
        default:
          throw new Error('No card found')
      }

      const promise1 = drawLuckyToUnloaded({
        actionId,
        turnData: lastTurnData,
        userCharacter: user ? user.toJSON().character.name : null,
        userId,
        userCard
      })
      await Promise.all([promise1])

      const result = await selectRoom(params.id, auth.user.id)
      broadcastRoomUpdate(params.id)

      return response.ok(result);
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }

  async react({ request, response, auth, params }) {
    const roomId = params.id
    const userId = auth.user.id
    const data = request.only(['cardId'])
    const { cardId } = data

    try {
      const { userCard, lastAction, lastTurnData } = await verifyUserCanReact({ roomId, userId, cardId })

      const userDataPromise = getUserCharatcter(userId, false)
      const attackerDataPromise = getUserCharatcter(lastTurnData.userId)
      const [roomUser, attackerData] = await Promise.all([userDataPromise, attackerDataPromise])
      const userData = roomUser.toJSON()

      const { details } = userCard.toJSON().card
      const userCardName = details.name

      if (userData.isDying) {
        if (userCardName !== 'birra') {
          throw new Error('Cannot play this card')
        } else {
          // user survives with last beer
          roomUser.isDying = false
          roomUser.lives = 1
          await Promise.all([
            roomUser.save(),
            handleCardSpend({ card: userCard, roomId }),
            handleUserTurn({ actionData: lastAction, userId, lives: roomUser.lives }),
            RoomActionReaction.create({
              actionId: lastAction.id,
              userId,
              cardId: details.cardId,
              cardName: userCardName,
              action: ACTION_TYPE.REACTION
            })
          ])

          const result = await selectRoom(params.id, auth.user.id)
          broadcastRoomUpdate(params.id)

          return response.ok(result);
        }
      }

      const unloadedCards = await RoomUnloadedCard.query().where('roomId', roomId).fetch()
      if (unloadedCards.toJSON().length) {
        throw new Error('Cannot react')
      }

      const isJanet = userData.character.name === 'calamity_janet' // bang and mancato can be switched
      const lastActionCardName = lastAction.cardNameAs || lastAction.cardName

      let canPlay = true
      console.log('Last action card name', lastActionCardName, ', played card', userCardName)

      switch (lastActionCardName) {
        case 'bang': {
          canPlay = userCardName === 'mancato' || (userCardName === 'bang' && isJanet)
          if (!canPlay) break;

          await playMancato({
            userCard,
            turnData: lastTurnData,
            userData,
            attackerData
          })
          break;
        }

        case 'duello': {
          canPlay = userCardName === 'bang' || (userCardName === 'mancato' && isJanet)
          if (!canPlay) break;

          const isInitiatorOfDuel = userId === lastAction.userId

          await playBangInDuel({
            userCard,
            actionData: lastAction,
            focusedUserId: isInitiatorOfDuel ? lastAction.targetUserId : lastAction.userId
          })
          break;
        }

        case 'gatling': {
          canPlay = userCardName === 'mancato' || (userCardName === 'bang' && isJanet)
          if (!canPlay) break;

          const promise1 = playCardReaction({
            userCard,
            actionData: lastAction,
            cardNameAs: 'mancato',
            cardName: userCardName
          })
          const promise2 = assignFocusedUserToNextPlayer({ actionId: lastAction.id, userId })
          await Promise.all([promise1, promise2])

          break;
        }

        case 'indiani': {
          canPlay = userCardName === 'bang' || (userCardName === 'mancato' && isJanet)
          if (!canPlay) break;

          const promise1 = playCardReaction({
            userCard,
            actionData: lastAction,
            cardNameAs: 'bang',
            cardName: userCardName
          })
          const promise2 = assignFocusedUserToNextPlayer({ actionId: lastAction.id, userId })
          await Promise.all([promise1, promise2])

          break;
        }

        default:
          break;
      }

      if (!canPlay) {
        throw new Error('Cannot play that card')
      }

      const result = await selectRoom(params.id, auth.user.id)
      broadcastRoomUpdate(params.id)

      return response.ok(result);
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }

  async turn({ request, response, auth, params }) {
    try {
      const userId = auth.user.id
      const roomUser = await User.query().where('id', userId).first()
      const cards = await getUserCards(userId)
      const unequippedCards = cards.toJSON().filter(c => !c.isEquipped)

      if (unequippedCards.length > roomUser.toJSON().lives) {
        throw new Error('Must discard a card')
      }

      await assignRoomTurnToNextPlayer(params.id)

      const result = await selectRoom(params.id, userId)
      broadcastRoomUpdate(params.id)

      return response.ok(result);
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }

  async turnAction({ response, auth, params }) {
    try {
      const roomUserPromise = getUserWithCards(auth.user.id)
      const actionPromise = getTurnAction(params.actionId)
      const userId = auth.user.id

      const [roomUser, action] = await Promise.all([roomUserPromise, actionPromise])
      const actionData = action.toJSON()

      if (action.focusedUserId !== userId) {
        throw new Error('Not your turn')
      }

      if (roomUser.lives <= 0) {
        throw new Error('Cannot play when you\'re dead')
      }

      const actionCard = actionData.cardNameAs || actionData.cardName
      if (actionCard === 'bang' || actionCard === 'gatling' || actionCard === 'emporio') {
        const unloadedCards = await RoomUnloadedCard.query().where('roomId', actionData.roomId).fetch()
        if (unloadedCards.toJSON().length) {
          throw new Error('Take the unloaded card(s) first')
        }
      }

      const userWillDie = roomUser.isDying
      const promises = []

      if (userWillDie) {
        await handleUserTurn({ actionData, userId }) // turn is coming from alive users, so kill user after
        promises.push(handleUserDeath({ roomUser }))
      } else {
        const resultLives = await damagePlayer({ roomUser, userId, lives: 1, actionData })
        if (resultLives >= 1) {
          promises.push(handleElGringoTakeCard({ userData: roomUser.toJSON(), attackerId: actionData.userId }))
          promises.push(handleUserTurn({ actionData, userId }))
        }
      }

      promises.push(RoomActionReaction.create({
        actionId: actionData.id,
        userId
      }))

      await Promise.all(promises)

      const result = await selectRoom(params.id, auth.user.id)
      broadcastRoomUpdate(params.id)

      return response.ok(result);
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }

  async takeCard({ request, response, auth, params }) {
    try {
      const userId = auth.user.id
      const data = request.only(['cardId', 'actionId'])
      const { cardId, actionId } = data
      const { id: roomId } = params

      await handleCardTakeConsequence({ cardId, roomId, userId, actionId })

      const result = await selectRoom(roomId, userId)
      broadcastRoomUpdate(params.id)

      return response.ok(result);
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }

  async discard({ request, response, auth, params }) {
    const data = request.only(['cardId', 'roomId', 'heal']) //
    const { roomId, cardId } = data
    const userId = auth.user.id

    try {
      const { userCard, lastTurnData } = await useCardVerification(roomId, userId, { cardId })

      if (userCard.isEquipped) {
        throw new Error('Can\'t discard the card')
      }

      const roomUser = await getUserWithCards(auth.user.id)
      const roomuserData = roomUser.toJSON()

      if (data.heal) {
        await handlePlayerDiscardHeal({
          roomUser,
          roomId: data.roomId,
          turnData: lastTurnData,
          cardData: userCard.toJSON()
        })
      } else {
        const unequippedCards = roomuserData.cards.filter(c => !c.isEquipped)
        if (unequippedCards.length <= roomuserData.lives) {
          throw new Error('Can\'t discard the card')
        }
      }

      const promises = [
        discardCard(cardId, roomId, userCard),
        RoomTurnAction.create({
          roomId,
          turnId: lastTurnData.id,
          userId,
          cardName: userCard.toJSON().card.details.name,
          action: ACTION_TYPE.DISCARD
        })
      ]

      await Promise.all(promises)

      broadcastRoomUpdate(params.id)

      return response.ok();
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }

  async leave({ request, response, auth, params }) {
    const roomId = Number(params.id)
    const userId = auth.user.id

    try {
      await setUserDisconnected(userId, true)

      broadcastRoomUpdate(params.id)

      return response.ok();
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }

  async kick({ response, auth, params }) {
    const roomId = Number(params.id)
    const userId = auth.user.id
    const kickedUserId = Number(params.userId)

    try {
      if (userId === kickedUserId) {
        throw new Error('Cannot kick yourself')
      }

      const userPromise = User.find(kickedUserId)
      const roomPromise = Room.find(roomId)
      const [user, room] = await Promise.all([userPromise, roomPromise])

      if (room.userId !== userId) {
        throw new Error('Cannot kick players out')
      }
      if (!user.isDisconnected) {
        throw new Error('Cannot kick present player')
      }
      if (room.state !== '1') {
        throw new Error('Cannot kick players at this stage')
      }
      if (user.lives === 0) {
        throw new Error('Cannot kick dead player')
      }
      if (!user.isDisconnected) {
        throw new Error('Cannot kick present player')
      }

      user.lives = 0
      await user.save()

      broadcastRoomUpdate(params.id)

      return response.ok();
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }
}

module.exports = PlayController
