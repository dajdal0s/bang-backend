'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class RoomsSchema extends Schema {
  up () {
    this.create('rooms', (table) => {
      table.increments()
      table.timestamps()

      table.string('name', 80).notNullable()
      table.integer('userId').unsigned()
      table.string('link').unique().notNullable()
      table.string('code', 80)

      table.enum('state', [0, 1, 2]).notNullable().defaultTo(0) // 0 not started, 1 started, 2 finished
      table.boolean('inviteOnly').defaultTo(false)

      table.enum('winner', [0, 1, 2])
    })
  }

  down () {
    this.drop('rooms')
  }
}

module.exports = RoomsSchema
