'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class RoomActionReactionsSchema extends Schema {
  up () {
    this.create('room_action_reactions', (table) => {
      table.increments()

      table.integer('actionId').unsigned().references('id').inTable('room_turn_actions').notNullable().onDelete('cascade')

      table.integer('userId').unsigned().references('id').inTable('users').onDelete('cascade')
      table.integer('cardId').unsigned().references('id').inTable('cards')
      table.string('cardName', 20)
      table.string('cardNameAs', 20) // for hero who plays mancato as bang and vice versa

      table.enum('action', [1, 2, 3, 4])
      table.boolean('hidden').defaultTo(false)
      table.boolean('hasDodged')
    })
  }

  down () {
    this.drop('room_action_reactions')
  }
}

module.exports = RoomActionReactionsSchema
