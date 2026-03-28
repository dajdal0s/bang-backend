'use strict'

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use('Schema')

class CardsSchema extends Schema {
  up () {
    this.create('cards', (table) => {
      table.increments()

      table.string('name', 80).notNullable().unique()
      table.boolean('isEquippable').defaultTo(false)
      table.boolean('isGun').defaultTo(false)

      table.boolean('requiresTarget').defaultTo(false)
      table.boolean('requiresTargetCard').defaultTo(false)

      table.enum('range', [-1, 0, 1, 2, 3, 4, 5]) // -1 all players, 0 self
      table.boolean('isBlocker').defaultTo(false) // when equipped, user can't draw cards
    })
  }

  down () {
    this.drop('cards')
  }
}

module.exports = CardsSchema
