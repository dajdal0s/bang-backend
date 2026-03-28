'use strict'

/** @type {typeof import('@adonisjs/lucid/src/Lucid/Model')} */
const Model = use('Model')

class RoomUserCard extends Model {
  static get createdAtColumn () {
    return null;
  }

  static get updatedAtColumn () {
    return null;
  }

  static get hidden () {
    return ['created_at', 'updated_at']
  }

  card () {
    return this.belongsTo('App/Models/Deck', 'cardId','id')
  }
}

module.exports = RoomUserCard
