'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class RoomTurnsSchema extends Schema {
  up () {
    this.create('room_turns', (table) => {
      table.increments()
      table.timestamps()

      table.integer('roomId').unsigned().references('id').inTable('rooms').notNullable().onDelete('cascade')
      table.integer('userId').unsigned().references('id').inTable('users').onDelete('cascade')

      table.boolean('isStarted').defaultTo(false)
    })
  }

  down () {
    this.drop('room_turns')
  }
}

module.exports = RoomTurnsSchema
