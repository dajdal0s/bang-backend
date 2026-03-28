'use strict';

const Message = use('App/Models/RoomChat');

const { broadcastMessageNew } = require('../../utils/socket.utils')

class ChatController {
  async postMessage({ request, auth, response }) {
    const data = request.only(['message'])
    const { roomId, id: userId, username } = auth.user

    try {
      const cleanedMessage = data.message.trim()
      if (!cleanedMessage.length) {
        throw new Error('The message cannot be empty')
      }

      if (cleanedMessage.length > 255) {
        throw new Error('The message is too long')
      }

      const message = await Message.create({
        roomId,
        userId,
        message: cleanedMessage
      })

      const messageData = {
        ...message.toJSON(),
        user: {
          id: userId,
          username
        }
      }

      broadcastMessageNew(roomId, messageData)
      return response.created(messageData)
    } catch (e) {
      console.error(e)
      return response.forbidden(e.message)
    }
  }
}

module.exports = ChatController
