'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class RoomUnloadedCardsSchema extends Schema {
  up () {
    this.create('room_unloaded_cards', (table) => {
      table.increments()

      table.integer('roomId').unsigned().references('id').inTable('rooms').notNullable().onDelete('cascade')
      table.integer('cardId').unsigned().references('id').inTable('decks').notNullable()

      table.boolean('isVisible').defaultTo(false)
      table.integer('userId') // for which user the card is visible
    })
  }

  down () {
    this.drop('room_unloaded_cards')
  }
}

module.exports = RoomUnloadedCardsSchema
