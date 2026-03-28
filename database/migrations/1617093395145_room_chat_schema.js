'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class RoomChatSchema extends Schema {
  up () {
    this.create('room_chats', (table) => {
      table.increments()
      table.timestamps()

      table.integer('roomId').unsigned().references('id').inTable('rooms').notNullable().onDelete('cascade')
      table.integer('userId').unsigned().references('id').inTable('users').notNullable()

      table.string('message').notNullable()
    })
  }

  down () {
    this.drop('room_chats')
  }
}

module.exports = RoomChatSchema
