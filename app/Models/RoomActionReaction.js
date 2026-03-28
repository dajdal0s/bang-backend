'use strict'

/** @type {typeof import('@adonisjs/lucid/src/Lucid/Model')} */
const Model = use('Model')

class RoomActionReaction extends Model {
  static get createdAtColumn () {
    return null;
  }

  static get updatedAtColumn () {
    return null;
  }

  user () {
    return this.belongsTo('App/Models/User', 'userId','id')
  }

  card () {
    return this.hasOne('App/Models/Card', 'cardId','id')
  }
}

module.exports = RoomActionReaction
