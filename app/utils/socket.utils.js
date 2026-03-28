const Ws = use('Ws')

const { selectRoomsAndCleanup } = require('../utils/room.utils')

function broadcast (id, type, data) {
  const channel = Ws.getChannel('room:*')
  if (!channel) return

  const topic = channel.topic(`room:${id}`)
  if (!topic) {
    console.error('Has no topic')
    return
  }

  // emit, broadcast, broadcastToAll
  topic.broadcast(`message`, {
    type,
    data
  });
}

async function broadcastRoomNew () {
  try {
    const topic = getChannelTopic('rooms:*', `rooms:new`)
    if (!topic) return

    const rooms = await selectRoomsAndCleanup();

    topic.broadcast(`message`, {
      type: 'rooms:new',
      data: rooms
    });
  } catch (e) {
    console.error(e)
  }
}

function broadcastRoomUpdate (id, data, type = 'room:update') {
  try {
    const topic = getChannelTopic('room:*', `room:${id}`)
    if (!topic) return

    topic.broadcast(`message`, {
      type,
      data
    });
  } catch (e) {
    console.error(e)
  }
}

function broadcastMessageNew (id, data) {
  try {
    const topic = getChannelTopic('room:*', `room:${id}`)
    if (!topic) return

    topic.broadcast(`message`, {
      type: 'message:new',
      data
    });
  } catch (e) {
    console.error(e)
  }
}

function getChannelTopic(channelName, topicName) {
  const channel = Ws.getChannel(channelName)
  if (!channel) throw new Error(`No channel ${channelName} found`)

  const topic = channel.topic(topicName)
  if (!topic) {
    console.error(`No topic ${topicName} found`)
  }

  return topic
}

module.exports = {
  broadcast,
  broadcastRoomUpdate,
  broadcastRoomNew,
  broadcastMessageNew
}
