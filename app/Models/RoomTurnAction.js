'use strict'

/** @type {typeof import('@adonisjs/lucid/src/Lucid/Model')} */
const Model = use('Model')

class RoomTurnAction extends Model {
  static get createdAtColumn () {
    return null;
  }

  static get updatedAtColumn () {
    return null;
  }

  card () {
    return this.hasOne('App/Models/Card', 'cardId','id')
  }

  reactions () {
    return this.hasMany('App/Models/RoomActionReaction', 'id','actionId')
  }

  user () {
    return this.belongsTo('App/Models/User', 'userId','id')
  }

  targetUser () {
    return this.belongsTo('App/Models/User', 'targetUserId','id')
  }
}

module.exports = RoomTurnAction
