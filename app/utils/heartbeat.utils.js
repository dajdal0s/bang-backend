const dayjs = require('dayjs')

const User = use('App/Models/User');
const Room = use('App/Models/Room');

const { deleteRoom } = require('../db/room')

async function storeUserHeartbeat(userId) {
  try {
    const user = await User.query().where('id', userId).first()
    user.updated_at = null
    await user.save()
  } catch (e) {
    console.error(e)
  }
}

async function setUserDisconnected(userId, destroyRoom = false) {
  try {
    const user = await User.query().where('id', userId).first()

    if (!user) return

    user.isDisconnected = true
    await user.save()

    const { roomId } = user

    const [users, room] = await Promise.all([
      User.query().where('roomId', roomId).fetch(),
      Room.find(roomId)
    ])
    const disconnectedUsers = users.toJSON().filter(u => u.isDisconnected)

    if (users.length === disconnectedUsers.length) {
      await deleteRoom(roomId)
      return
    }

    if (destroyRoom) {
      if (room.userId === userId) {
        if (room.state !== '1') {
          await deleteRoom(roomId)
        }
      } else if (room.state === '0') {
        await user.delete()
      }
    }
  } catch (e) {
    console.error(e)
  }
}

async function checkRoomHeartbeat(roomId) {
  const inactiveUsers = await User
    .query()
    .where('roomId', roomId)
    .andWhere('updated_at', '<=', dayjs().subtract(20, 'seconds').format('YYYY-MM-DD HH:mm:ss'))
    .andWhere('isDisconnected', false)
    .fetch()
}

module.exports = {
  checkRoomHeartbeat,
  setUserDisconnected,
  storeUserHeartbeat
}
