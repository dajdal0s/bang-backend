'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class RoomActionsSchema extends Schema {
  up () {
    this.create('room_turn_actions', (table) => {
      table.increments()

      table.integer('roomId').unsigned().references('id').inTable('rooms').notNullable().onDelete('cascade')
      table.integer('turnId').unsigned().references('id').inTable('room_turns').notNullable().onDelete('cascade')

      table.integer('userId').unsigned().references('id').inTable('users').onDelete('cascade')
      table.integer('targetUserId').unsigned().references('id').inTable('users').onDelete('cascade').defaultTo(null)
      table.integer('focusedUserId').unsigned().references('id').inTable('users').onDelete('cascade').defaultTo(null)
      table.integer('activeCardId').unsigned().references('id').inTable('cards')
      table.integer('takenCardId').unsigned().references('id').inTable('cards')

      table.string('cardName', 20)
      table.string('cardNameAs', 20)

      table.enum('action', [1, 2, 3, 4])
      table.boolean('hidden').defaultTo(false)
    })
  }

  down () {
    this.drop('room_actions')
  }
}

module.exports = RoomActionsSchema
