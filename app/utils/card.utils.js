const shuffle = require('lodash/shuffle')

const ACTION_TYPE = require('../const/action')
const ROLES = require('../const/roles')
const SUITS = require('../const/suits')

const RoomActionReaction = use('App/Models/RoomActionReaction');
const RoomUserCard = use('App/Models/RoomUserCard');
const RoomSpentCard = use('App/Models/RoomSpentCard');
const RoomUnloadedCard = use('App/Models/RoomUnloadedCard');
const RoomTurnAction = use('App/Models/RoomTurnAction');
const RoomDeck = use('App/Models/RoomDeck');
const Deck = use('App/Models/Deck');
const User = use('App/Models/User');

const { getUserCard, getUserWithCards, getUserWithCharacter, getUserCards } = require('../db/user')
const { getCard, getLastAction, getLastTurn, getTurnAction, selectUsers } = require('../db/room')
const {
  getIsPlayerInRange,
  getAlreadyPlayedMancato,
  getUserCharatcter,
  assignCardsToPlayerFromDeck,
  handlePlayerDrawAction,
  healPlayer,
  handlePlayerHeal,
  damagePlayer
} = require('../utils/player.utils')
const { assignRoomActionFocusedUser, takeCardsFromDeck, assignCardToNextPlayer, assignRoomTurnToNextPlayer, assignFocusedUserToNextPlayer } = require('../utils/room.utils')
const { broadcastRoomUpdate } = require('../utils/socket.utils')

/**
 * Takes only unequipped card
 * @param userId
 * @returns {Promise<null|*>}
 */
async function getRandomCardFromUser(userId) {
  const cards = await RoomUserCard.query().where('userId', userId).fetch() // make sure it's roomuserid
  const cardsJson = cards.toJSON()
  const unequippedCards = cardsJson.filter(c => !c.isEquipped)
  console.log('User', userId, 'has', unequippedCards.length, 'unequipped cards')
  if (!unequippedCards.length) return null

  const randomNumber = Math.floor(Math.random() * unequippedCards.length);
  const randomCard = unequippedCards[randomNumber]

  return getUserCard(randomCard.id);
}

async function spendCard(userCard, roomId, { userData, targetUserId } = {}) {
  const { userId } = userCard
  const promise1 = RoomSpentCard.create({
    roomId,
    cardId: userCard.cardId
  })
  const promise2 = userCard.delete()
  await Promise.all([promise1, promise2])

  // TODO conditional fetch
  if (!userData) {
    const user = await getUserWithCards(targetUserId || userId)
    userData = user.toJSON()
  }
  console.log('Spend card from', userData.character.name)

  await handleSuzyDrawCards({ userData })

  return
}

async function handleSuzyDrawCards({ userData }) {
  if (userData.character.name === 'suzy_lafayette') {
    const unequippedCards = userData.cards.filter(c => !c.isEquipped)
    console.log(unequippedCards)
    console.log(`Suzy lafayette has ${unequippedCards.length} cards`)

    if (!unequippedCards.length) {
      await assignCardsToPlayerFromDeck({ userId: userData.id, roomId: userData.roomId, count: 1 })
    }
  }
}

async function discardCard(roomCardId, roomId, userCard) {
  if (!userCard) {
    userCard = await RoomUserCard.query()
      .where('id', roomCardId)
      .with('card')
      .with('card.details')
      .first()
  }
  await spendCard(userCard, roomId)
  return userCard
}

function canPlayBang(turnData, userData) {
  const bangs = turnData.actions.filter(a => a.cardNameAs === 'bang' && a.action !== ACTION_TYPE.DISCARD)
  console.log('Played bangs:', bangs.length)
  if (!bangs.length) return true;

  // already played bang, now we have to find out whether has vulcanic
  const hasVulcanic = userData.cards.find(c => c.isEquipped && c.card.details.name === 'volcanic')
  console.log('Has vulcanic:', !!hasVulcanic)
  if (hasVulcanic) return true

  // if not vulcanic, whether is willy the kid
  const isWilly = userData.character.name === 'willy_the_kid'
  console.log('Is Willy The Kid:', isWilly)
  return isWilly
}

async function playBang({ userCard, targetId, turnData }) {
  const { roomId } = turnData

  try {
    const userData = await getUserWithCards(userCard.userId)

    const canPlay = canPlayBang(turnData, userData.toJSON());
    if (!canPlay) {
      throw new Error('Can\'t play another bang')
    }

    const hasRange = await getIsPlayerInRange(userData.toJSON(), targetId, { roomId, isShooting: true })
    if (!hasRange) {
      throw new Error('No range')
    }

    const promise1 = spendCard(userCard, roomId)

    return Promise.all([promise1])
  } catch (e) {
    throw e
  }
}

async function playCardReaction({ userCard, actionData, cardNameAs, action = ACTION_TYPE.REACTION }) {
  const { id, roomId } = actionData

  try {
    const userCardData = userCard.toJSON()
    const { cardId } = userCardData.card

    const promise1 = spendCard(userCard, roomId)
    const promise2 = RoomActionReaction.create({
      actionId: id,
      userId: userCard.userId,
      cardId,
      cardName: userCardData.card.details.name,
      cardNameAs,
      action: ACTION_TYPE.REACTION
    })

    await Promise.all([promise1, promise2])
  } catch (e) {
    throw e
  }
}

async function playBangInDuel({ userCard, actionData, focusedUserId }) {
  const promise1 = playCardReaction({
    userCard,
    actionData,
    cardNameAs: 'bang',
    action: ACTION_TYPE.ACTION
  })
  const promise2 = assignRoomActionFocusedUser({
    actionId: actionData.id,
    focusedUserId
  })
  return await Promise.all([promise1, promise2])
}

async function playBirra({ userCard, turnData }) {
  const { roomId } = turnData
  const { userId } = userCard

  try {
    const roomUserPromise = getUserWithCards(userId)
    const roomUsersPromise = selectUsers(roomId)
    const [roomUser, roomUsers] = await Promise.all([roomUserPromise, roomUsersPromise])

    await handlePlayerHeal(roomUser, roomUsers)

    const promise1 = spendCard(userCard, roomId)

    return Promise.all([promise1])
  } catch (e) {
    throw e
  }
}

async function playSaloon({ userCard, turnData }) {
  const { roomId } = turnData
  const { userId } = userCard

  try {
    const roomUsers = await selectUsers(roomId)

    const promises = roomUsers.map(userData => {
      if (userData.lives > 0) return healPlayer({ userId: userData.id })
    })
    await Promise.all(promises)

    const promise1 = spendCard(userCard, roomId)

    return Promise.all([promise1])
  } catch (e) {
    throw e
  }
}

async function playCatBalou({ userCard, targetCardId, turnData }) {
  const { roomId } = turnData

  try {
    const delectedCard = await getCard(targetCardId); // TODO random card

    if (!delectedCard) {
      throw new Error('User doesn\'t gave that card')
    }

    const delectedCardData = delectedCard.toJSON()

    // cat balou must be first
    // user's card
    await spendCard(userCard, roomId)
    await spendCard(delectedCard, roomId)

    return delectedCardData.userId
  } catch (e) {
    throw e
  }
}

async function playPrigione({ userCard, targetUserId, turnData }) {
  const { roomId } = turnData

  try {
    if (userCard.isEquipped) {
      throw new Error('Can\'t assign equipped card')
    }

    const target = await getUserWithCards(targetUserId)
    if (target.role === ROLES.SHERIFF) {
      throw new Error('Sheriff cannot go to prison')
    }

    const alreadyIsInPrison = getUserIsInPrison(target.toJSON().cards)
    if (alreadyIsInPrison) {
      throw new Error('Already is in prison')
    }

    userCard.userId = targetUserId;
    userCard.isEquipped = true;
    const userCardData = userCard.toJSON()

    // user's card
    const promise1 = userCard.save()

    return Promise.all([promise1])
  } catch (e) {
    throw e
  }
}

async function playMancato({ userCard, turnData, userData, attackerData }) {
  const { roomId, actions } = turnData

  try {
    const userCardData = userCard.toJSON()
    const { cardId } = userCardData.card

    const promise1 = spendCard(userCard, roomId)
    const promise2 = RoomActionReaction.create({
      actionId: actions[actions.length - 1].id,
      userId: userCard.userId,
      cardId,
      cardNameAs: 'mancato',
      cardName: userCardData.card.details.name,
      action: ACTION_TYPE.REACTION
    })

    await Promise.all([promise1, promise2])
    await getCanProceedWithMancato({ attackerData, turnData, userData, userCardData })
  } catch (e) {
    throw e
  }
}

async function getCanProceedWithMancato({ attackerData, turnData, userData, userCardData, actions }) {
  let canProceedWithNextTurn = true
  const needTwoMancato = attackerData.character.name === 'slab_the_killer'
  if (needTwoMancato) {
    console.log('Need two mancato')
    const alreadyPlayed = getAlreadyPlayedMancato({ actions: actions || turnData.actions, userData })
    console.log('Already played mancato?', alreadyPlayed)
    if (!alreadyPlayed) canProceedWithNextTurn = false
  }
  // close the current action
  if (canProceedWithNextTurn) {
    const lastAction = await getLastAction(attackerData.roomId)
    lastAction.focusedUserId = null
    await lastAction.save()
  }
}

async function playDuel({ userCard, targetUserId, turnData }) {
  const { roomId } = turnData
  const userCardData = userCard.toJSON()

  try {
    // user's card
    const promise1 = spendCard(userCard, roomId)

    return Promise.all([promise1])
  } catch (e) {
    throw e
  }
}

async function playDiligenzaOrWellsFargo({ userCard, turnData, count = 2 }) {
  const { roomId } = turnData
  const userCardData = userCard.toJSON()
  const { userId } = userCard

  try {
    // user's card
    const promise1 = spendCard(userCard, roomId)
    const promise2 = assignCardsToPlayerFromDeck({ count, roomId, userId })

    return Promise.all([promise1, promise2])
  } catch (e) {
    throw e
  }
}

async function playIndiansOrGatling({ userCard, turnData }) {
  const { roomId } = turnData

  try {
    // user's card
    const promise1 = spendCard(userCard, roomId)

    return Promise.all([promise1])
  } catch (e) {
    throw e
  }
}

async function playEmporio({ userCard, turnData }) {
  const { roomId } = turnData

  try {
    const userCardData = userCard.toJSON()
    const roomUsers = await User.query().where('roomId', roomId).andWhere('lives', '>=', 1).fetch()

    // user's card
    const promise1 = spendCard(userCard, roomId)

    const cardsPromise = takeCardsFromDeck(roomId, roomUsers.toJSON().length)

    const [, cards] = await Promise.all([promise1, cardsPromise])
    const unloadedCards = await createUnloadedCards(cards)

    return unloadedCards
  } catch (e) {
    throw e
  }
}

async function playPanico({ userCard, turnData, targetCardId }) {
  const { roomId } = turnData

  try {
    const userDataPromise = getUserWithCards(userCard.userId)
    const takenCardPromise = getCard(targetCardId)

    const [user, takenCard] = await Promise.all([userDataPromise, takenCardPromise]);
    const userData = user.toJSON()
    const takenCardData = takenCard.toJSON()

    const targetId = takenCardData.userId;

    const hasRange = await getIsPlayerInRange(userData, takenCard.userId, { roomId, isShooting: false });
    if (!hasRange) {
      throw new Error('No range')
    }

    const promise1 = spendCard(userCard, roomId)

    await Promise.all([promise1])

    // if equipped, take the one, if not, take random one
    if (takenCard.isEquipped) {
      await moveCardToUser(takenCard, userData.id)
    } else {
      await takeRandomCardFromUser(userData.id, targetId);
    }

    return targetId
  } catch (e) {
    throw e
  }
}

async function drawLuckyToUnloaded({ userCard, userId, turnData, userCharacter, actionId }) {
  const { roomId } = turnData

  try {
    let userCardData
    if (userCard) {
      userCardData = userCard.toJSON()
      if (!userId) userId = userCardData.userId
    }

    if (!userCharacter) {
      const user = await getUserWithCards(userId)
      userCharacter = user.toJSON().character.name
    }
    console.log('Drawing lucky card with', userCharacter)

    const lastAction = turnData.actions[turnData.actions.length - 1]
    console.log(actionId, lastAction)
    if (!actionId) actionId = lastAction.id

    // Jourdonnais character that draws barile
    if (!userCard) {
      const lastCardName = lastAction.cardNameAs || lastAction.cardName
      const usesMancato = lastCardName === 'bang' || lastCardName === 'gatling'

      if (userCharacter === 'jourdonnais' && usesMancato) {
        console.log('Special character needs mancato')
      } else {
        throw new Error('Cannot draw')
      }
    }

    const cardName = userCardData ? userCardData.card.details.name : 'Unknown'

    // user's card - don't spend barile
    if (cardName !== 'barile' && cardName !== 'dinamite' && cardName !== 'Unknown') {
      await spendCard(userCard, roomId)
    }

    const isLuckyDuke = userCharacter === 'lucky_duke'
    console.log('Is Lucky Duke?', isLuckyDuke)
    const cards = await takeCardsFromDeck(roomId, isLuckyDuke ? 2 : 1)

    if (!isLuckyDuke && cards.length === 1) {
      setTimeout(() => {
        handleAutoTakeCardsFromUnloaded(cards[0], { userId, actionId })
      }, 1500)
    }

    const unloadedCards = await createUnloadedCards(cards)

    return unloadedCards
  } catch (e) {
    throw e
  }
}

async function handleAutoTakeCardsFromUnloaded(cardinDeck, { userId, actionId }) {
  const { roomId, cardId } = cardinDeck

  const unloadedCard = await RoomUnloadedCard.query().where('cardId', cardId).andWhere('roomId', roomId).first()

  if (unloadedCard) {
    try {
      await handleCardTakeConsequence({ cardId: unloadedCard.id, roomId, userId, actionId })
      broadcastRoomUpdate(roomId)
    } catch (e) {
      console.error(e)
      console.error('Card already taken')
    }
  }
}

/**
 * All the logic for barile, dynamite, prigione..
 * @param cardId
 * @param roomId
 * @param userId
 * @param actionId
 * @returns {Promise<void>}
 */
async function handleCardTakeConsequence({ cardId, roomId, userId, actionId }) {
  const roomUser = await getUserWithCards(userId)
  const roomUserData = roomUser.toJSON()

  if (!actionId) {
    throw new Error('No action')
  }

  const actionPromise = getTurnAction(actionId)
  const lastActionPromise = getLastAction(roomId)
  const [action, lastAction] = await Promise.all([actionPromise, lastActionPromise])
  const actionData = action.toJSON()

  if (actionData.focusedUserId !== userId || lastAction.id !== actionId) {
    throw new Error('Not your turn')
  }

  let card;
  const promises = []
  const cardName = actionData.cardNameAs || actionData.cardName
  let cardNameAs // for band and drawn barile
  let isDodged
  let hidden = false

  switch (cardName) {
    case 'emporio':
      card = await takeCardFromUnloadedDeck(cardId, userId);
      const promise1 = assignFocusedUserToNextPlayer({ lastAction: action, userId })

      promises.push(promise1)
      break

    case 'dinamite':
      card = await spendCardFromUnloadedDeck(cardId, roomId, { spendCards: true });

      const isExploding = getDynamiteExplosion(card)
      isDodged = !isExploding
      console.log('Dynamite exploded?', isExploding)
      const dynamiteCard = await handleFindDynamiteByUser(userId)

      if (isExploding) {
        promises.push(damagePlayer({ roomUser, userId, lives: 3, actionData }))
        promises.push(handleCardSpend({ card: dynamiteCard, roomId }))
      } else {
        promises.push(assignCardToNextPlayer({ roomId, userId, card: dynamiteCard }))
        action.focusedUserId = null
        promises.push(action.save())
      }

      break

    case 'prigione':
      card = await spendCardFromUnloadedDeck(cardId, roomId, { spendCards: true })

      const gotOut = getUserGotOutFromPrison(card)
      isDodged = gotOut
      console.log('Got out from prison?', gotOut)
      if (!gotOut) {
        promises.push(assignRoomTurnToNextPlayer(roomId))
      }

      action.focusedUserId = null
      promises.push(action.save())
      break

    // we respond with barrel card
    case 'bang':
      const cardPromise = await spendCardFromUnloadedDeck(cardId, roomId, { spendCards: true });
      const attackerPromise = getUserCharatcter(lastAction.userId)
      const result = await Promise.all([cardPromise, attackerPromise])
      card = result[0]
      const attackerData = result[1]

      isDodged = getUserGotOutFromPrison(card)
      console.log('Dodged bang?', isDodged)

      if (isDodged) {
        cardNameAs = 'mancato' // mark dodged by calling it mancato
        let closeTurn = true
        if (attackerData.character.name === 'slab_the_killer') {
          console.log('Drawing lucky card on Slab')
          const turnData = await getLastTurn(roomId);
          closeTurn = await getAlreadyPlayedMancato({ actions: turnData.toJSON().actions, roomUserData })
          console.log('Already played?', closeTurn)
        }

        if (closeTurn) {
          action.focusedUserId = null
          promises.push(action.save())
        }
      }

      break

    case 'gatling':
      card = await spendCardFromUnloadedDeck(cardId, roomId, { spendCards: true });
      isDodged = getUserGotOutFromPrison(card)
      console.log('Dodged gatling?', isDodged)

      if (isDodged) {
        promises.push(
          assignFocusedUserToNextPlayer({ lastAction, userId })
        )
      }

      break

    case 'kit_carlson':
      // Kit Carlson unloads 3 cards, takes 2, returns 1
      if (roomUserData.character.name !== 'kit_carlson') {
        throw new Error('Cannot take cards')
      }

      hidden = true
      const unloadedCards = await RoomUnloadedCard.query().where('roomId', roomId).fetch()
      const unloadedCardsData = unloadedCards.toJSON()

      // has taken 1 card, 1 card is left to take - close the focus
      if (unloadedCardsData.length === 2) {
        card = await takeCardFromUnloadedDeck(cardId, userId);

        action.focusedUserId = null;

        const leftCard = unloadedCardsData.find(c => c.id !== cardId)

        promises.push(returnCardsFromUnloadedDeck({
          spendCards: false,
          roomId,
          newCardsData: [{ cardId: leftCard.cardId, roomId }]
        }))
        promises.push(action.save())
        promises.push(handlePlayerDrawAction({ roomId, turnId: lastAction.turnId, userId }))
      } else { // has taken 0 cards
        card = await takeCardFromUnloadedDeck(cardId, userId);
      }
      break

    default:
      throw new Error('Cannot take card')
  }

  promises.push(RoomActionReaction.create({
    actionId: actionData.id,
    userId: roomUserData.id,
    cardId: card.details.id,
    cardName: card.details.name,
    cardNameAs,
    hidden,
    action: ACTION_TYPE.DRAW,
    hasDodged: isDodged
  }))

  await Promise.all(promises)
}

async function verifyUserHasCard(cardId, userId) {
  const userCard = await getUserCard(cardId)
  if (!userCard || userCard.userId !== userId) {
    throw new Error('You don\'t have that card')
  }
  return userCard
}

async function useCardVerification(roomId, userId, {
  isStarted = true,
  verifyFocused = true,
  verifyTurn = true,
  cardId,
  userCharacter = ''
} = {}) {
  const lastTurn = await getLastTurn(roomId)
  const lastTurnData = lastTurn.toJSON()
  let userCard
  let user

  if (verifyTurn && lastTurnData.userId !== userId) {
    throw new Error('Not your turn')
  } else if (isStarted !== null && Boolean(lastTurnData.isStarted) !== isStarted) {
    throw new Error('Can\'t play card')
  }

  if (verifyFocused && lastTurnData.actions.length) {
    const lastAction = lastTurnData.actions[lastTurnData.actions.length - 1]
    if (lastAction.focusedUserId) {
      throw new Error('Action not finished')
    }
  }

  if (userCharacter) {
    user = await getUserWithCharacter(userId)
    console.log(user.character.name, userCharacter)
    if (user.toJSON().character.name !== userCharacter) {
      throw new Error('Cannot play with this character')
    }
  }

  if (cardId) {
    userCard = await verifyUserHasCard(cardId, userId)
  }

  return {
    userCard,
    lastTurnData,
    user
  }
}

async function verifyUserCanReact({ roomId, userId, cardId }) {
  const lastTurn = await getLastTurn(roomId)
  const lastTurnData = lastTurn.toJSON()

  const { actions } = lastTurnData
  if (!actions.length) {
    throw new Error('Not your turn')
  }

  const lastAction = actions[actions.length - 1]
  if (lastAction.focusedUserId !== userId) {
    throw new Error('Not your turn')
  }

  const userCardPromise = verifyUserHasCard(cardId, userId)
  const userCharacterPromise = getUserCharatcter(userId)
  const [userCard, userWithCharacter] = await Promise.all([userCardPromise, userCharacterPromise])

  const cardData = userCard.toJSON()
  const cardName = cardData.card.details.name

  const isJanet = userWithCharacter.character.name === 'calamity_janet'
  let canPlay

  switch (lastAction.cardNameAs || lastAction.cardName) {
    case 'bang':
    case 'gatling':
      canPlay = cardName === 'mancato' || (cardName === 'bang') && isJanet
      break
    case 'indiani':
    case 'duello':
      canPlay = cardName === 'bang' || (cardName === 'mancato') && isJanet
      break
    default:
  }

  if (!canPlay) {
    canPlay = cardName === 'birra' && userWithCharacter.isDying
  }

  if (!canPlay) {
    throw new Error('Cannot play that card')
  }

  return {
    userCard,
    lastTurn,
    lastTurnData,
    lastAction
  }
}

async function handleEquipCard({ userCard, roomId }) {
  const { details } = userCard.toJSON().card

  const userCards = await RoomUserCard
    .query()
    .where('userId', userCard.userId)
    .with('card')
    .with('card.details')
    .fetch()

  if (details.isGun) {
    const equippedGun = userCards.toJSON().find(c => c.isEquipped && c.card.details.isGun)

    if (equippedGun) {
      const gunCard = await RoomUserCard.find(equippedGun.id)
      await spendCard(gunCard, roomId)
    }
  } else {
    const hasCard = userCards.toJSON().find(c => c.isEquipped && c.card.details.name === details.name)
    if (hasCard) {
      throw new Error('Already has that card equipped')
    }
  }

  userCard.isEquipped = true
  await userCard.save()
}

async function createUnloadedCards(cards, isVisible = true, userId) {
  const result = []
  cards.forEach(cardData => {
    result.push({ cardId: cardData.cardId, roomId: cardData.roomId, isVisible, userId })
  })

  const createdCards = await RoomUnloadedCard.createMany(result)

  return createdCards
}

async function takeCardFromUnloadedDeck(id, userId) {
  const card = await RoomUnloadedCard.find(id)
  const { cardId } = card

  if (!card) {
    throw new Error('Card not available')
  }

  const promise1 = card.delete()
  const promise2 = RoomUserCard.create({
    cardId,
    userId
  })

  await Promise.all([promise1, promise2])

  const cardInDeck = await Deck.query().where('id', cardId).with('details').first()

  return cardInDeck.toJSON()
}

async function spendCardFromUnloadedDeck(id, roomId, { spendCards = false, returnCards = false } = {}) {
  const card = await RoomUnloadedCard.find(id)

  if (!card) {
    throw new Error('Card not available')
  }

  const { cardId } = card

  if (spendCards || returnCards) {
    const leftCards = await RoomUnloadedCard.query().where('roomId', roomId).fetch()
    const leftCardsData = leftCards.toJSON().filter(card => card.id !== id)
    console.log(`Found ${leftCardsData.length} to put back in the deck`)

    if (leftCardsData.length) {
      // return the cards to the deck
      const newCards = leftCardsData.map(c => ({ cardId: c.cardId, roomId }))

      await returnCardsFromUnloadedDeck({ roomId, spendCards, newCardsData: newCards })
    }
  }

  await handleCardSpend({ card, roomId, cardId })

  const cardInDeck = await Deck.query().where('id', cardId).with('details').first()

  return cardInDeck.toJSON()
}

/**
 *
 * @param roomId
 * @param spendCards - either put back to spent or return to the user
 * @param newCardsData
 * @returns {Promise<void>}
 */
async function returnCardsFromUnloadedDeck({ roomId, spendCards = true, newCardsData }) {
  const deleteLeftPromise = RoomUnloadedCard.query().where('roomId', roomId).delete()

  // return the cards to the deck
  let returnLeftPromise

  if (spendCards) {
    returnLeftPromise = RoomSpentCard.createMany(newCardsData)
  } else {
    returnLeftPromise = RoomDeck.createMany(newCardsData)
  }

  await Promise.all([deleteLeftPromise, returnLeftPromise])
}

async function handleCardSpend({ card, cardId, roomId }) {
  if (!card) {
    card = await RoomUserCard.find(cardId)
  }

  const promise1 = card.delete()
  // spend the selected card
  const promise2 = RoomSpentCard.create({ roomId, cardId: cardId || card.cardId })
  await Promise.all([promise1, promise2])

  return
}

async function handleFindDynamiteByUser(userId) {
  const userCards = await getUserCards(userId)
  const userCardsData = userCards.toJSON()
  const dynamite = userCardsData.find(c => c.card.details.name === 'dinamite' && c.isEquipped)

  const dynamiteCard = await RoomUserCard.find(dynamite.id)

  return dynamiteCard
}

async function takeRandomCardFromUser(myUserId, targetUserId, { throwError = true } = {}) {
  const randomCard = await getRandomCardFromUser(targetUserId);
  if (throwError && !randomCard) {
    throw new Error('User has no cards')
  }

  const resultPromise = moveCardToUser(randomCard, myUserId)
  const targetUserPromise = getUserWithCards(targetUserId);
  const [result, targetUser] = await Promise.all([resultPromise, targetUserPromise])

  const targetUserData = targetUser.toJSON()

  await handleSuzyDrawCards({ userData: targetUserData })

  return result
}

async function moveCardToUser(takenCard, targetUserId) {
  const newCardPromise = RoomUserCard.create({ userId: targetUserId, cardId: takenCard.cardId })
  const [, newCard] = await Promise.all([takenCard.delete(), newCardPromise]);
  return newCard
}

function getDynamiteExplosion(card) {
  const isExploding = card.rank >= Number(2) && card.rank <= Number(9) && card.suit === SUITS.SPADES

  return isExploding
}

function getUserGotOutFromPrison(card) {
  return card.suit === SUITS.HEARTS
}

// TODO
async function handleElGringoTakeCard({ userId, userData, attackerId }) {
  if (!userData) {
    userData = await getUserCharatcter(userId)
  } else {
    userId = userData.id
  }
  if (userData.character.name !== 'el_gringo') return

  return takeRandomCardFromUser(userId, attackerId, { throwError: false })
}

function getUserIsInPrison(cards) {
  return cards.find(c => c.isEquipped && c.card.details.name === 'prigione')
}

module.exports = {
  createUnloadedCards,
  discardCard,
  handleEquipCard,
  drawLuckyToUnloaded,
  handleCardSpend,
  handleCardTakeConsequence,
  handleElGringoTakeCard,
  playBang,
  playBangInDuel,
  playCardReaction,
  playBirra,
  playCatBalou,
  playDuel,
  playDiligenzaOrWellsFargo,
  playEmporio,
  playIndiansOrGatling,
  playMancato,
  playPanico,
  playPrigione,
  playSaloon,
  takeRandomCardFromUser,
  useCardVerification,
  verifyUserCanReact
}
