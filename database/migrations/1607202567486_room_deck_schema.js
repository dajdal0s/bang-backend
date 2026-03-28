'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class RoomDeckSchema extends Schema {
  up () {
    this.create('room_decks', (table) => {
      table.increments()

      table.integer('roomId').unsigned().references('id').inTable('rooms').notNullable().onDelete('cascade')
      table.integer('cardId').unsigned().references('id').inTable('decks').notNullable()
    })
  }

  down () {
    this.drop('room_decks')
  }
}

module.exports = RoomDeckSchema
