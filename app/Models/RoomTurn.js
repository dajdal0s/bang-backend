'use strict'

/** @type {typeof import('@adonisjs/lucid/src/Lucid/Model')} */
const Model = use('Model')

class RoomTurn extends Model {
  actions () {
    return this.hasMany('App/Models/RoomTurnAction', 'id','turnId')
  }
}

module.exports = RoomTurn
