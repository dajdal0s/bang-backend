const shuffle = require('lodash/shuffle')

const Deck = use('App/Models/Deck');
const Room = use('App/Models/Room');
const RoomDeck = use('App/Models/RoomDeck');
const RoomTurn = use('App/Models/RoomTurn');
const RoomTurnAction = use('App/Models/RoomTurnAction');
const RoomSpentCard = use('App/Models/RoomSpentCard');
const RoomUserCard = use('App/Models/RoomUserCard');
const User = use('App/Models/User');
const RoomUnloadedCard = use('App/Models/RoomUnloadedCard');

const ROLES = require('../const/roles')
const { selectAllRooms } = require('../db/room')
const { cleanRoomData } = require('../utils/data.utils')

async function createRoomDeck(roomId) {
  const cards = await Deck.all()
  const randomCards = shuffle(cards.toJSON())

  const roomDeckData = []
  randomCards.forEach(card => {
    roomDeckData.push({ cardId: card.id, roomId })
  })

  await RoomDeck.createMany(roomDeckData)

  return randomCards
}

async function createRoomDeckFromSpentCards(roomId) {
  console.log('Ran out of cards, shuffling deck')
  const cards = await RoomSpentCard.query().where('roomId', roomId).fetch()
  const randomCards = shuffle(cards.toJSON())

  const roomDeckData = []
  randomCards.forEach(card => {
    roomDeckData.push({ cardId: card.cardId, roomId })
  })

  const promise1 = RoomDeck.createMany(roomDeckData)
  const promise2 = RoomSpentCard
    .query()
    .where('roomId', roomId)
    .delete()

  await Promise.all([promise1, promise2])

  return randomCards
}

async function takeCardsFromDeck(roomId, numberOfCards) {
  console.log(`Taking cards from deck: ${numberOfCards}`)
  const allCards = await RoomDeck.query().where('roomId', roomId).count('* as total')
  const allCardsLength = allCards[0].total
  console.log('Available in deck', allCardsLength)

  const promises = []
  let cardsData

  if (allCardsLength >= numberOfCards) {
    const cards = await RoomDeck.query().where('roomId', roomId).limit(numberOfCards).orderBy('id', 'desc').fetch()
    console.log(`Taking cards from deck: ${cards.toJSON().length}`)
    cardsData = cards.toJSON()
    promises.push(deleteCardsFromDeck(cardsData))

    if (allCardsLength === numberOfCards) {
      promises.push(createRoomDeckFromSpentCards(roomId))
    }
  } else {
    const takenCards = await RoomDeck.query().where('roomId', roomId).orderBy('id', 'desc').fetch()
    const takenCardsLength = takenCards.toJSON().length;

    cardsData = takenCards.toJSON()

    console.log(`Taking cards from deck: ${takenCardsLength}`)
    console.log('Shuffling deck')

    await deleteCardsFromDeck(cardsData)
    const leftCardsToTake = numberOfCards - takenCardsLength
    await createRoomDeckFromSpentCards(roomId)

    const leftCards = await RoomDeck.query().where('roomId', roomId).limit(leftCardsToTake).orderBy('id', 'desc').fetch()
    const leftCardsData = leftCards.toJSON()
    console.log(`Taking more from shuffled deck: ${leftCardsData.length}`)

    cardsData = [
      ...cardsData,
      ...leftCardsData
    ]

    promises.push(deleteCardsFromDeck(leftCardsData))
  }

  await Promise.all(promises)

  return cardsData
}

async function deleteCardsFromDeck(cardsData) {
  const idsToDelete = cardsData.map(card => card.id)
  await RoomDeck
    .query()
    .whereIn('id', idsToDelete)
    .delete()
}

async function assignRoomTurnToNextPlayer(roomId) {
  const turnsPromise = RoomTurn.query().where('roomId', roomId).fetch()
  const roomUsersPromise = User.query().where('roomId', roomId).andWhere('isSpectating', false).fetch()
  const [turns, roomUsers] = await Promise.all([turnsPromise, roomUsersPromise])
  const usersJson = roomUsers.toJSON()

  let turnUserId

  if (!turns.toJSON().length) {
    const sheriff = usersJson.find(u => u.role === ROLES.SHERIFF)
    turnUserId = sheriff.id
  } else {
    const lastTurn = await RoomTurn.query().where('roomId', roomId).orderBy('id', 'desc').first()
    turnUserId = await getNextPlayerInRoom({ roomId: lastTurn.roomId, userId: lastTurn.userId, users: usersJson })
  }

  return RoomTurn.create({
    roomId,
    userId: turnUserId
  })
}

/**
 * Either provide last action, or action id
 * @param lastAction
 * @param userId
 * @param actionId
 * @returns {Promise<*>}
 */
async function assignFocusedUserToNextPlayer({ lastAction, userId, actionId }) {
  if (!lastAction) {
    lastAction = await RoomTurnAction.find(actionId)
  }
  const focusedUserId = await getNextPlayerInRoom({ roomId: lastAction.roomId, userId })

  // the wheel ends at the creator of the action
  if (focusedUserId === lastAction.userId) {
    lastAction.focusedUserId = null
  } else {
    lastAction.focusedUserId = focusedUserId
  }

  await lastAction.save()
  return lastAction
}

async function getNextPlayerInRoom({ roomId, userId, users }) {
  if (!users) {
    const roomUsers = await User.query().where('roomId', roomId).fetch()
    users = roomUsers.toJSON()
  }

  const aliveUsers = users.filter(u => u.lives > 0 && !u.isSpectating)

  let turnUserId

  const lastActiveUserIndex = aliveUsers.findIndex(u => u.id === userId)
  const isLastInOrder = lastActiveUserIndex === aliveUsers.length - 1
  const nextIndex = isLastInOrder ? 0 : lastActiveUserIndex + 1
  turnUserId = aliveUsers[nextIndex].id

  return turnUserId
}

async function assignRoomTurnToNextPlayerId(roomId) {
  const turns = await RoomTurn.query().where('roomId', roomId).fetch()
  const roomUsers = await User.query().where('roomId', roomId).fetch()
  const usersJson = roomUsers.toJSON()
  const aliveUsers = usersJson.filter(u => u.lives > 0 && !u.isSpectating)

  let turnUserId

  if (!turns.toJSON().length) {
    const sheriff = aliveUsers.find(u => u.role === ROLES.SHERIFF)
    turnUserId = sheriff.id
  } else {
    const lastTurn = await RoomTurn.query().where('roomId', roomId).orderBy('id', 'desc').first()
    const lastActiveUserIndex = aliveUsers.findIndex(u => u.id === lastTurn.userId)
    const isLastInOrder = lastActiveUserIndex === aliveUsers.length - 1
    const nextIndex = isLastInOrder ? 0 : lastActiveUserIndex + 1
    turnUserId = aliveUsers[nextIndex].id
  }

  RoomTurn.create({
    roomId,
    userId: turnUserId
  })
}

async function assignRoomActionFocusedUser({ actionId, focusedUserId }) {
  try {
    const turn = await RoomTurnAction.find(actionId)
    turn.focusedUserId = focusedUserId
    await turn.save()
  } catch (e) {
    throw e
  }
}

async function handleRoomStateSet({ id, room }, state) {
  if (!room) {
    room = await Room.find(id)
  }
  console.log('Handle room state set to', state)
  room.state = `${state}`
  await room.save()
  return room
}

async function selectRoomsAndCleanup() {
  const rooms = await selectAllRooms();

  rooms.forEach(room => {
    cleanRoomData(room);
    delete room.link;
  })

  return rooms
}

async function assignCardToNextPlayer({ roomId, userId, cardId, card }) {
  const nextPlayerId = await getNextPlayerInRoom({ roomId, userId })

  if (!card) {
    card = await RoomUserCard.find(cardId)
  }

  card.userId = nextPlayerId
  await card.save()

  return card
}

async function handleUserTurn({ actionData, userId, lives = 0 }) {
  const cardName = actionData.cardNameAs || actionData.cardName
  const actionId = actionData.id
  let turnPromise

  switch (cardName) {
    case 'duello':
    case 'bang':
      turnPromise = assignRoomActionFocusedUser({ actionId, focusedUserId: null })
      break
    case 'indiani':
    case 'gatling':
      turnPromise = assignFocusedUserToNextPlayer({ actionId, userId })
      break
    case 'dinamite':
      if (lives < 1) {
        turnPromise = assignRoomTurnToNextPlayerId(actionData.roomId)
      } else {
        turnPromise = assignRoomActionFocusedUser({ actionId, focusedUserId: null })
      }
      break
    default:
      break
  }

  await turnPromise
  return
}

async function resetRoom(id) {
  const [users] = await Promise.all([
    User.query().where('roomId', id).fetch(),
    RoomDeck.query().where('roomId', id).delete(),
    RoomSpentCard.query().where('roomId', id).delete(),
    RoomTurn.query().where('roomId', id).delete(),
    RoomUnloadedCard.query().where('roomId', id).delete()
  ])

  await Promise.all([
    Promise.all(
      users.toJSON().map(u => RoomUserCard.query().where('userId', u.id).delete())
    ),
    createRoomDeck(id)
  ])

  return users
}

module.exports = {
  assignCardToNextPlayer,
  assignRoomActionFocusedUser,
  assignFocusedUserToNextPlayer,
  createRoomDeck,
  createRoomDeckFromSpentCards,
  takeCardsFromDeck,
  assignRoomTurnToNextPlayer,
  getNextPlayerInRoom,
  handleRoomStateSet,
  handleUserTurn,
  resetRoom,
  selectRoomsAndCleanup
}
