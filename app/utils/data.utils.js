const ROLES = require('../const/roles')

function trimObjectValues(data) {
  Object.keys(data).forEach(key => {
    const value = data[key]
    if (typeof value === 'string') data[key] = value.trim()
  })
}

function cleanRoomData(room, userId) {
  room.users.forEach(user => {
    const { lives, role } = user
    const isMe = user.id === userId
    const isDead = lives <= 0
    const isSheriff = role === ROLES.SHERIFF
    const gameIsOver = room.state === '2'
    if (!isMe && !isSheriff && !isDead && !gameIsOver) {
      delete user.role
    }

    user.cards && user.cards.forEach(card => {
      if (!card.isVisible && !isMe && !card.isEquipped) {
        delete card.cardId
        delete card.card
      }
    })
  })

  if (room.unloadedCards) room.unloadedCards.forEach(unloadedCard => {
    if (!unloadedCard.isVisible && unloadedCard.userId !== userId) {
      delete unloadedCard.cardId
      delete unloadedCard.card
    }
  })

  return room
}

module.exports = {
  cleanRoomData,
  trimObjectValues
}
