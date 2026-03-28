'use strict'

/** @type {typeof import('@adonisjs/lucid/src/Lucid/Model')} */
const Model = use('Model')

class RoomUnloadedCard extends Model {
  static get createdAtColumn () {
    return null;
  }

  static get updatedAtColumn () {
    return null;
  }

  card () {
    return this.belongsTo('App/Models/Deck', 'cardId','id')
  }
}

module.exports = RoomUnloadedCard
