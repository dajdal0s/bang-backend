const User = use('App/Models/User');
const RoomUserCard = use('App/Models/RoomUserCard');

async function findUser (id) {
  return User.find(id)
}

async function createUser (data) {
  const user = new User()
  user.merge(data)

  await user.save()

  return user
}

async function getUserCard(cardId) {
  const card = await RoomUserCard.query().where('id', cardId).with('card').with('card.details').first()

  return card
}

async function getUserCards(roomUserId) {
  const cards = await RoomUserCard.query().where('userId', roomUserId).with('card').with('card.details').fetch()

  return cards
}

async function getUserWithCards(userId) {
  return User.query().where('id', userId)
    .with('cards')
    .with('cards.card')
    .with('cards.card.details')
    .with('character')
    .first()
}

async function getUserWithCharacter(userId) {
  return User.query().where('id', userId)
    .with('character')
    .first()
}

async function getUsersInRoom(roomId) {
  const result = await User.query().where('roomId', roomId).fetch()
  return result.toJSON()
}

module.exports = {
  createUser,
  findUser,
  getUserCard,
  getUserCards,
  getUsersInRoom,
  getUserWithCards,
  getUserWithCharacter
}
