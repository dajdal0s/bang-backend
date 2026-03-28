'use strict'

const { setUserDisconnected, storeUserHeartbeat } = require('../../utils/heartbeat.utils')
const { broadcastRoomUpdate } = require('../../utils/socket.utils')

class RoomUpdateController {
  constructor (params) {
    const { socket, request, auth } = params
    this.socket = socket
    this.request = request
    this.auth = auth

    console.log('A new subscription for room topic', socket.topic)
  }

  onMessage (message) {
    console.log('got message', message)
  }

  // not used now
  onHeartbeat() {
    const user = this.auth.user
    storeUserHeartbeat(user.id)
  }

  async onClose () {
    const user = this.auth.user
    console.log('Closing subscription for room topic', this.socket.topic, user.username)
    await setUserDisconnected(user.id)
    broadcastRoomUpdate(user.roomId)
  }
}

module.exports = RoomUpdateController
