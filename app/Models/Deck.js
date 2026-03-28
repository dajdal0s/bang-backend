'use strict'

/** @type {typeof import('@adonisjs/lucid/src/Lucid/Model')} */
const Model = use('Model')

class Deck extends Model {
  details () {
    return this.belongsTo('App/Models/Card', 'cardId','id')
  }
}

module.exports = Deck
