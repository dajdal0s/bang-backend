'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class RoomsSchema extends Schema {
  up () {
    this.alter('rooms', (table) => {
      table.integer('userId').unsigned().references('id').inTable('users').notNullable().onDelete('cascade').alter()
    })
  }
}

module.exports = RoomsSchema
