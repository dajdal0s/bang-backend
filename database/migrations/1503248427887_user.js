"use strict";

/** @type {import('@adonisjs/lucid/src/Schema')} */
const Schema = use("Schema");

class UserSchema extends Schema {
  up() {
    this.create("users", (table) => {
      table.increments();
      table.timestamps();

      table.string("username", 20).notNullable();
      table.string("password", 60).nullable();

      table
        .integer("roomId")
        .unsigned()
        .references("id")
        .inTable("rooms")
        .onDelete("cascade");
      table
        .integer("characterId")
        .unsigned()
        .references("id")
        .inTable("characters")
        .onDelete("set null");

      table.enum("role", [1, 2, 3, 4]); // 1 sheriff, 2 vice, 3 bandit, 4 renegade
      table.integer("lives").defaultTo(0);
      table.integer("maxLives").defaultTo(0);

      table.boolean("isDisconnected").defaultTo(false);
      table.boolean("isDying").defaultTo(false);
      table.boolean("isSpectating").defaultTo(false);
    });
  }

  down() {
    this.drop("users");
  }
}

module.exports = UserSchema;
