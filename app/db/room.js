const { v4: uuidv4 } = require('uuid');
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')

const Room = use('App/Models/Room');
const RoomUserCard = use('App/Models/RoomUserCard');
const RoomTurn = use('App/Models/RoomTurn');
const RoomTurnAction = use('App/Models/RoomTurnAction');
const RoomActionReaction = use('App/Models/RoomActionReaction');
const RoomSpentCard = use('App/Models/RoomSpentCard');
const User = use('App/Models/User');

const {
  cleanRoomData,
  sortRoomUsers
} = require('../utils/data.utils')

dayjs.extend(utc)

async function createRoom(roomData, userData) {
  const room = new Room()
  room.name = roomData.name
  room.inviteOnly = roomData.inviteOnly
  room.userId = userData.id
  room.link = uuidv4()
  room.code = roomData.code
  await room.save()

  return room
}

async function selectRoom(roomId, userId, { doCleanup = true, checkForUser = true } = {}) {
  if (checkForUser) {
    const hasUser = await User.query().where('roomId', roomId).andWhere('id', userId).first()

    if (!hasUser) {
      throw new Error('No access');
    }
  }

  const promise1 = Room.query().where('id', roomId)
    .with('users')
    .with('users.cards')
    .with('users.cards.card')
    .with('users.cards.card.details')
    .with('users.character')
    .with('unloadedCards')
    .with('unloadedCards.card')
    .with('unloadedCards.card.details')
    .with('turns')
    .with('turns.actions')
    .with('turns.actions.reactions')
    .with('turns.actions.user', (builder) => {
      builder.select('id', 'username')
    })
    .with('turns.actions.targetUser', (builder) => {
      builder.select('id', 'username')
    })
    .with('turns.actions.reactions.user', (builder) => {
      builder.select('id', 'username')
    })
    .with('spentCards')
    .with('messages')
    .with('messages.user', (builder) => {
      builder.select('id', 'username')
    })
    .first()

  const promise2 = RoomSpentCard.query()
    .where('roomId', roomId)
    .with('card')
    .with('card.details')
    .orderBy('id', 'desc')
    .limit(3)
    .fetch()

  const [room, lastSpentCards] = await Promise.all([promise1, promise2])
  const lastSpentCardsData = lastSpentCards.toJSON()

  let result = room.toJSON()
  result.lastSpentCards = []

  if (doCleanup) result = cleanRoomData(result, userId)
  if (lastSpentCardsData.length) {
    result.lastSpentCards = lastSpentCardsData.reverse() // TODO good order?
  }

  return result
}

async function selectAllRooms() {
  const promises = []
  promises.push(Room.query().where('updated_at', '<=', dayjs().subtract(3, 'hours').format('YYYY-MM-DD HH:mm:ss')).delete())
  promises.push(User.query().where('roomId', null).delete())
  await Promise.all(promises)

  const rooms = await Room.query().where('inviteOnly', false).andWhere('state', '!=', '2').with('users').fetch()
  return rooms.toJSON()
}

async function selectUsers(roomId) {
  const users = await User.query().where('roomId', roomId).andWhere('isSpectating', false).fetch();
  return users.toJSON()
}

async function findRoomUser(username, roomId) {
  const roomUser = await User.query().where('username', username).andWhere('roomId', roomId).first();
  return roomUser
}

async function getLastTurn(roomId) {
  const turn = await RoomTurn.query().where('roomId', roomId)
    .with('actions')
    .with('actions.card')
    .with('actions.reactions')
    .orderBy('id', 'desc')
    .first();
  return turn
}

async function getLastAction(roomId) {
  const result = await RoomTurnAction.query()
    .where('roomId', roomId)
    .with('reactions')
    .orderBy('id', 'desc')
    .first();
  return result
}

async function getCard(id) {
  return RoomUserCard.query().where('id', id).with('card').with('card.details').first();
}

async function getTurnAction(actionId) {
  const action = await RoomTurnAction.query()
    .where('id', actionId)
    .with('reactions')
    .first()
  return action
}

async function getPlayedReaction({ actionId, cardName, userId }) {
  const result = await RoomActionReaction.query().where('actionId', actionId).fetch()
  const resultData = result.toJSON()
  const hasPlayed = resultData.filter(reaction => {
    const foundCardName = reaction.cardNameAs || reaction.cardName
    return foundCardName === cardName && reaction.userId === userId
  })
  return hasPlayed.length
}

async function deleteRoom(id) {
  return Room.query().where('id', id).delete()
}

module.exports = {
  createRoom,
  deleteRoom,
  findRoomUser,
  getCard,
  getLastAction,
  getLastTurn,
  getPlayedReaction,
  getTurnAction,
  selectAllRooms,
  selectRoom,
  selectUsers
}
