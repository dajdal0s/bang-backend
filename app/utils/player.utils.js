const shuffle = require('lodash/shuffle')

const ROLE_COMPOSITION = require('../const/roleComposition')
const ROLES = require('../const/roles')
const SUITS = require('../const/suits')
const ACTION = require('../const/action')

const User = use('App/Models/User');
const Room = use('App/Models/Room');
const Deck = use('App/Models/Deck');
const Character = use('App/Models/Character');
const RoomUserCard = use('App/Models/RoomUserCard');
const RoomSpentCard = use('App/Models/RoomSpentCard');
const RoomTurnAction = use('App/Models/RoomTurnAction');

const { findUser, getUserWithCards } = require('../db/user')
const { getLastAction, selectUsers } = require('../db/room')
const { assignRoomTurnToNextPlayer, takeCardsFromDeck, handleRoomStateSet, handleUserTurn } = require('../utils/room.utils')

async function assignRolesToUsers(users, characters) {
  const availableRoles = [...ROLE_COMPOSITION].slice(0, users.length)
  const randomRoles = shuffle(availableRoles)
  let sheriffId

  const randomCharacters = shuffle(characters)
  randomCharacters.slice(0, users.length)

  const promise = users.map(async (user, index) => {
    const foundUser = await User.find(user.id)
    const character = randomCharacters[index]
    const role = randomRoles[index]
    let lives

    if (role === ROLES.SHERIFF) {
      lives = character.lives + 1
      sheriffId = foundUser.id
    } else {
      lives = character.lives
    }

    foundUser.role = role
    foundUser.characterId = character.id
    foundUser.lives = lives
    foundUser.maxLives = lives
    users[index].lives = lives

    return foundUser.save()
  })

  await Promise.all(promise)

  return sheriffId
}

async function getIsPlayerInRange(attackingUserData, victimUserId, { roomId, isShooting = false }) {
  const victimUserPromise = getUserWithCards(victimUserId);
  const allPlayersPromise = User.query().where('roomId', roomId).fetch();

  const [victimUser, players] = await Promise.all([victimUserPromise, allPlayersPromise])


  if (!victimUser) {
    throw new Error('No target selected')
  }

  // attacker range
  let attackerRange = 1
  if (isShooting) {
    const shooterGun = attackingUserData.cards.find(c => {
      const isGun = c.card.details.isGun
      return c.isEquipped && (isGun === true || isGun === 1)
    })
    if (shooterGun) {
      attackerRange = Number(shooterGun.card.details.range)
      console.log('Gun range:', attackerRange)
    }
  }
  console.log('Attacker range:', attackerRange)
  // mirino means user has +1 range
  const hasMirino = attackingUserData.cards.find(c => c.isEquipped && c.card.details.name === 'mirino')
  if (hasMirino) {
    attackerRange += 1
  }
  console.log('Has Mirino:', !!hasMirino)
  const isRoseDoolan = attackingUserData.character.name === 'rose_doolan'
  if (isRoseDoolan) {
    attackerRange += 1
  }
  console.log('Is Rose Doolan:', isRoseDoolan)
  console.log('Final range:', attackerRange)

  // sort users, start with attacker
  const sortedUsers = sortRoomUsers(players.toJSON(), attackingUserData.id)
  const aliveUsers = sortedUsers.filter(u => u.lives >= 1)

  // victim distance
  const victimUserData = victimUser.toJSON()
  const victimDistanceLeft = aliveUsers.findIndex(u => u.id === victimUserId)
  const victimDistanceRight = aliveUsers.length - victimDistanceLeft
  let victimDistance = Math.min(victimDistanceLeft, victimDistanceRight)
  console.log('Victim distance:', victimDistanceLeft, victimDistanceRight, ' - ', victimDistance)
  // mustang means user is +1 far away
  const victimHasMustang = victimUserData.cards.find(c => c.isEquipped && c.card.details.name === 'mustang')
  if (victimHasMustang) {
    victimDistance += 1
  }
  console.log('Victim has Mustang:', !!victimHasMustang)
  const victimIsPaulRegret = victimUserData.character.name === 'paul_regret'
  if (victimIsPaulRegret) {
    victimDistance += 1
  }
  console.log('Victim is Paul Regret:', victimIsPaulRegret)
  console.log('Victim final distance:', victimDistance)

  return attackerRange >= victimDistance;
}

function getPlayersLivesCount(users) {
  let lives = 0
  users.forEach(user => lives += user.lives)
  return lives
}

async function assignCardsToPlayers(users, cards) {
  if (!cards.length) {
    throw new Error('No cards')
  }

  const promise = users.map(async (user) => {
    const foundUser = await User.find(user.id)
    const cardsForUser = []
    const userLives = foundUser.role === ROLES.SHERIFF ? foundUser.lives - 1 : foundUser.lives

    for (let i = 0; i < userLives; i++) {
      cardsForUser.push({ cardId: cards[i].cardId, userId: foundUser.id })
    }

    cards.splice(0, userLives)

    return RoomUserCard.createMany(cardsForUser)
  })

  return Promise.all(promise)
}

async function assignCardsToPlayer(userId, roomId, cards, { showSecond } = {}) {
  if (!cards.length) {
    throw new Error('No cards')
  }

  const foundUser = await User.query().where('id', userId).andWhere('roomId', roomId).first()
  const cardsForUser = []

  for (let i = 0; i < cards.length; i++) {
    const card = { cardId: cards[i].cardId, userId: foundUser.id }
    if (showSecond && i === 1) card.isVisible = true
    cardsForUser.push(card)
  }

  return RoomUserCard.createMany(cardsForUser)
}

async function assignCardsToPlayerFromDeck({ roomId, count, userId, showSecond = false }) {
  const cards = await takeCardsFromDeck(roomId, count)
  const result = await assignCardsToPlayer(userId, roomId, cards, { showSecond })

  return result
}

function sortRoomUsers(users, userId) {
  const myIndex = users.findIndex(user => user.id === userId)

  if (myIndex < 0) return users;

  for (let i = 0; i < myIndex; i++) {
    const firstUser = users[0]
    users.splice(0, 1)
    users.push(firstUser)
  }

  return users
}

async function getUserCharatcter(userId, returnData = true) {
  const result = await User.query().where('id', userId).with('character').first()
  console.log('Get user character for', userId, ': ', JSON.stringify(result))

  if (returnData) return result.toJSON()
  return result
}

function getAlreadyPlayedMancato({ actions }) {
  if (!actions.length) return false

  const lastAction = actions[actions.length - 1]
  console.log('Already played mancato?', JSON.stringify(lastAction))
  if (!lastAction.reactions.length) return false

  const mancatoCount = lastAction.reactions.filter(a => a.cardNameAs === 'mancato') // TODO check user id too?

  return mancatoCount.length >= 1
}

function getMyUserFromRoom(roomData, userId) {
  const users = roomData.users
  const result = users.find(u => u.id === userId)
  return result
}

/**
 * Either provide the user or their id
 * @param roomUser
 * @param roomUserId
 * @returns {Promise<void>}
 */
async function healPlayer({ roomUser, userId }) {
  try {
    if (!roomUser) {
      roomUser = await getUserWithCards(userId);
    }

    const userData = roomUser.toJSON()

    const isSheriff = userData.role === ROLES.SHERIFF;
    let availableLives = userData.character.lives;
    if (isSheriff) availableLives += 1

    if (userData.lives >= availableLives) {
      return
    }

    roomUser.lives = userData.lives + 1
    await roomUser.save()
  } catch (e) {
    throw e
  }
}

async function damagePlayer({ roomUser, userId, lives = 1, callback, actionData }) {
  const promises = []

  try {
    if (!roomUser) {
      roomUser = await getUserWithCards(userId);
    }
    if (!userId) userId = roomUser.id
    const { roomId } = roomUser

    const userData = roomUser.toJSON()
    const availableLives = userData.lives
    const livesToTake = Math.min(availableLives, lives)
    const resultLives = availableLives - livesToTake

    roomUser.lives = resultLives

    if (resultLives > 0) {
      if (userData.character.name === 'bart_cassidy') {
        promises.push(assignCardsToPlayerFromDeck({ userId, roomId, count: 1 }))
      }
      if (callback) {
        await callback(resultLives)
      }
    } else {
      const users = await selectUsers(roomId)
      const aliveUsers = users.filter(u => u.lives > 0)

      // user is dying, give them a chance to play beer
      if (aliveUsers.length > 2) {
        const hasBeer = userData.cards && userData.cards.find(c => c.card.details.name === 'birra')
        if (hasBeer) {
          roomUser.isDying = true
          roomUser.lives = 1
        } else {
          await handleUserTurn({ actionData, userId })
          await handleUserDeath({ roomUser, userId })
        }
      } else {
        await handleUserDeath({ roomUser, userId })
      }
    }

    promises.push(roomUser.save())

    await Promise.all(promises)

    return resultLives
  } catch (e) {
    throw e
  }
}

async function handleUserDeath({ roomUser, userId }) {
  const promises = []
  if (!roomUser) {
    roomUser = await getUserCharatcter(userId)
  }

  roomUser.isDying = false
  roomUser.lives = 0
  await roomUser.save()

  const userData = roomUser.toJSON()

  const { roomId } = roomUser
  const players = await User.query().where('roomId', roomId).andWhere('lives', '>', 0).fetch()
  const playersData = players.toJSON()

  // only 1 alive player left, end the game
  const sheriffAndVice = playersData.filter(p => p.role === ROLES.SHERIFF || p.role === ROLES.VICE)
  if (playersData.length <= 1 || userData.role === ROLES.SHERIFF || sheriffAndVice.length === playersData.length) {
    console.log('Player dead, end game')
    promises.push(handleRoomStateSet({ id: roomId }, 2))
  } else {
    console.log('Player dead, continue game')
    promises.push(handleDeadPlayerCardsMove(roomUser))

    if (userData.role === ROLES.BANDIT) {
      const lastAction = await getLastAction(roomId)
      if (lastAction.cardName !== 'dinamite') {
        let targetId = lastAction.userId
        if (lastAction.cardName === 'duello') {
          const actionMadeByMe = lastAction.userId === userId
          if (actionMadeByMe) targetId = lastAction.targetUserId
        }
        promises.push(assignCardsToPlayerFromDeck({ userId: targetId, roomId, count: 3 }))
      }
    }
  }

  await Promise.all(promises)
}

async function handleDeadPlayerCardsMove(userData) {
  const roomId = userData.roomId
  const userCards = await RoomUserCard.query().where('userId', userData.id).fetch()
  const userCardsData = userCards.toJSON()

  console.log(`Killing a player with ${userCardsData.length} cards`)

  const promises = []

  if (userCardsData.length) {
    const isVulture = userData.character.name === 'vulture_sam'
    console.log('Is dead player Vulture Sam?', isVulture)
    let hasVulture = false
    let foundUser

    if (!isVulture) {
      const users = await User.query().where('roomId', roomId).andWhere('isSpectating', false).with('character').fetch()
      foundUser = users.toJSON().find(u => u.character && u.character.name === 'vulture_sam')
      if (foundUser && foundUser.lives > 0) hasVulture = true
    }
    console.log(`Is Vulture Sam present?`, hasVulture)

    if (hasVulture) {
      // TODO outsource take & move cards
      const newCards = userCardsData.map(c => ({
        userId: foundUser.id,
        isEquipped: false,
        cardId: c.cardId
      }))
      promises.push(RoomUserCard.createMany(newCards))
      promises.push(RoomUserCard.query().where('userId', userData.id).delete())
    } else {
      promises.push(spendUserCards({
        cardsData: userCardsData,
        roomId,
        userId: userData.id
      }))
    }
  }

  await Promise.all(promises)

  if (userData.role === ROLES.VICE) {
    const lastAction = await getLastAction(roomId)
    const attackingUser = await findUser(lastAction.userId)

    if (attackingUser.role === ROLES.SHERIFF) {
      await spendUserCards({ userId: attackingUser.id, roomId })
    }
  }

  return true
}

function playerHasPrisonOrDynamite({ roomData, userId }) {
  const user = roomData.users.find(u => u.id === userId)

  const hasDynamite = playerHasCard(user.cards, 'dinamite', true)
  if (hasDynamite) {
    console.log('User has dynamite')
    return true
  }

  const hasPrison = playerHasCard(user.cards, 'prigione', true)
  if (hasPrison) {
    console.log('User is in prison')
    return true
  }

  return false
}

function playerHasCard(userCardsData, name, shouldBeEquipped = false) {
  const result = userCardsData.find(c => {
    const card = c.card.details.name === name
    const isEquipped = shouldBeEquipped && c.isEquipped
    return (isEquipped && card)
  })
  return result
}

function getAlivePlayers(roomUsers) {
  return roomUsers.filter(u => u.lives > 0)
}

async function handlePlayerHeal(user, roomUsers) {
  if (roomUsers !== undefined) {
    const alivePlayers = getAlivePlayers(roomUsers)
    if (alivePlayers.length <= 2) {
      throw new Error('Cannot play Beer when there is 2 players left')
    }
  }

  if (user.lives === user.maxLives) {
    throw new Error('You are at maximum health')
  }

  await healPlayer({ roomUser: user })
}

async function handleBlackJackCards({ cards, userId, roomId }) {
  const secondCard = cards[1].toJSON()

  const cardData = await Deck.find(secondCard.cardId)
  const suit = cardData.suit
  const drawMore = suit === SUITS.HEARTS || suit === SUITS.DIAMONDS

  console.log('Second card data', cardData.toJSON())
  if (drawMore) {
    console.log('Drawing 1 more card')
    await assignCardsToPlayerFromDeck({ userId, roomId, count: 1 })
  }
}

async function hideUserVisibleCard(userId) {
  const lastVisibleCard = await RoomUserCard
    .query()
    .where('userId', userId)
    .andWhere('isVisible', 1)
    .orderBy('id', 'desc')
    .first()
  lastVisibleCard.isVisible = false
  return lastVisibleCard.save()
}

async function assignLastSpentCard({ roomId, userId }) {
  const card = await RoomSpentCard.query().where('roomId', roomId).orderBy('id', 'desc').first()
  const userCardPromise = RoomUserCard.create({ userId, cardId: card.cardId })

  await Promise.all([card.delete(), userCardPromise])
}

async function handlePlayerDiscardHeal({ roomUser, roomId, turnData, cardData }) {
  const userData = roomUser.toJSON()

  if (userData.character.name !== 'sid_ketchum') {
    throw new Error('Can\'t heal by discarding')
  }

  const discardedCards = await RoomTurnAction.query()
    .where('roomId', roomId)
    .andWhere('turnId', turnData.id)
    .andWhere('userId', userData.id)
    .andWhere('cardNameAs', 'sid_ketchum')
    .fetch()
  const cardsLength = discardedCards.toJSON().length
  const hasDiscarded = cardsLength !== 0 && cardsLength % 2 !== 0

  console.log('Discard card to heal. Has player already discarded one?', hasDiscarded)

  const promises = [RoomTurnAction.create({
    roomId,
    turnId: turnData.id,
    userId: userData.id,
    cardNameAs: 'sid_ketchum',
    activeCardId: cardData.card.details.id,
    hidden: true
  })]

  if (hasDiscarded) {
    promises.push(handlePlayerHeal(roomUser))
  }

  await Promise.all(promises)

  return hasDiscarded
}

async function spendUserCards({ cardsData, roomId, userId }) {
  if (!cardsData) {
    const userCards = await RoomUserCard.query().where('userId', userId).fetch()
    cardsData = userCards.toJSON()
  }

  const spentCards = cardsData.map(c => ({
    cardId: c.cardId,
    roomId
  }))

  const promises = [RoomSpentCard.createMany(spentCards)]

  if (userId) {
    promises.push(RoomUserCard.query().where('userId', userId).delete())
  }
  return Promise.all(promises)
}

async function handlePlayerDrawAction({ roomId, turnId, userId, targetUserId }) {
  return RoomTurnAction.create({
    roomId,
    turnId,
    userId,
    targetUserId,
    action: ACTION.DRAW
  })
}

async function startGame({ users, room }) {
  const playingUsers = users.filter(u => !u.isSpectating)

  const characters = await Character.all()
  const promise1 = handleRoomStateSet({ room }, 1)

  await assignRolesToUsers(playingUsers, characters.toJSON())

  const allPlayersLivesCount = getPlayersLivesCount(playingUsers)
  const cardsForUsers = await takeCardsFromDeck(room.id, allPlayersLivesCount - 1)

  const promise2 = assignCardsToPlayers(playingUsers, cardsForUsers)
  const promise3 = assignRoomTurnToNextPlayer(room.id)

  await Promise.all([promise1, promise2, promise3])
}

module.exports = {
  assignCardsToPlayers,
  assignCardsToPlayerFromDeck,
  assignLastSpentCard,
  assignRolesToUsers,
  getPlayersLivesCount,
  handleBlackJackCards,
  handlePlayerDiscardHeal,
  handlePlayerDrawAction,
  handlePlayerHeal,
  handleUserDeath,
  healPlayer,
  hideUserVisibleCard,
  damagePlayer,
  getIsPlayerInRange,
  getUserCharatcter,
  getAlreadyPlayedMancato,
  getMyUserFromRoom,
  playerHasPrisonOrDynamite,
  startGame
}
