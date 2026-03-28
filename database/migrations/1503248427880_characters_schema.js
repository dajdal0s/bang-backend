'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class CharactersSchema extends Schema {
  up () {
    this.create('characters', (table) => {
      table.increments()

      table.string('name', 80).notNullable().unique()
      table.integer('lives')
    })
  }

  down () {
    this.drop('characters')
  }
}

module.exports = CharactersSchema
