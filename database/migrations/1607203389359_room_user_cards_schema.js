'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class RoomUserCardsSchema extends Schema {
  up () {
    this.create('room_user_cards', (table) => {
      table.increments()

      table.integer('userId').unsigned().references('id').inTable('users').onDelete('cascade')
      table.integer('cardId').unsigned().references('id').inTable('decks')

      table.boolean('isEquipped').defaultsTo(false)
      table.boolean('isVisible').defaultsTo(false)
    })
  }

  down () {
    this.drop('room_user_cards')
  }
}

module.exports = RoomUserCardsSchema
