'use strict'

/** @type {typeof import('@adonisjs/lucid/src/Lucid/Model')} */
const Model = use('Model')

class Room extends Model {
  static boot () {
    super.boot()
  }

  users () {
    return this.hasMany('App/Models/User', 'id','roomId')
  }

  deck () {
    return this.hasMany('App/Models/RoomDeck', 'id','roomId')
  }

  unloadedCards () {
    return this.hasMany('App/Models/RoomUnloadedCard', 'id','roomId')
  }

  spentCards () {
    return this.hasMany('App/Models/RoomSpentCard', 'id','roomId')
  }

  turns () {
    return this.hasMany('App/Models/RoomTurn', 'id','roomId')
  }

  messages () {
    return this.hasMany('App/Models/RoomChat', 'id','roomId')
  }
}

module.exports = Room
