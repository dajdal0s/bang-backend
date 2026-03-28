'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class DeckSchema extends Schema {
  up () {
    this.create('decks', (table) => {
      table.increments()

      table.integer('cardId').unsigned().references('id').inTable('cards').notNullable()

      table.enum('rank', ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']).notNullable()
      table.enum('suit', [1, 2, 3, 4]).notNullable() // diamonds, clubs, hearts, spades
    })
  }

  down () {
    this.drop('decks')
  }
}

module.exports = DeckSchema
