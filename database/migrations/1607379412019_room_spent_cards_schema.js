'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class RoomSpentCardsSchema extends Schema {
  up () {
    this.create('room_spent_cards', (table) => {
      table.increments()

      table.integer('roomId').unsigned().references('id').inTable('rooms').notNullable().onDelete('cascade')
      table.integer('cardId').unsigned().references('id').inTable('decks').notNullable()
    })
  }

  down () {
    this.drop('room_spent_cards')
  }
}

module.exports = RoomSpentCardsSchema
