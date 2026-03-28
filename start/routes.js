'use strict'

/*
|--------------------------------------------------------------------------
| Routes
|--------------------------------------------------------------------------
|
| Http routes are entry points to your web application. You can create
| routes for different URL's and bind Controller actions to them.
|
| A complete guide on routing is available here.
| http://adonisjs.com/docs/4.1/routing
|
*/

/** @type {typeof import('@adonisjs/framework/src/Route/Manager')} */
const Route = use('Route')

// healthcheck
Route.get('/', () => 'Hello world')

// self
Route.get('/me', 'UserController.select').middleware(['auth'])

// free to see rooms
Route
  .group(() => {
    Route.get('', 'RoomController.selectAll')
    Route.post('', 'RoomController.create')
    Route.post(':id', 'RoomController.join')
  })
  .prefix('rooms')

// user auth rooms
Route
  .group(() => {
    Route.get(':id', 'RoomController.select')
    Route.post(':id/start', 'RoomController.start')
    Route.post(':id/draw', 'RoomController.draw')

    Route.post(':id/restart', 'RoomController.restart')

    Route.post(':id/play', 'PlayController.playCard')
    Route.post(':id/drawLucky', 'PlayController.drawLucky') // for jourdonnais draw
    Route.post(':id/drawLucky/:cardId', 'PlayController.drawLucky') // prison, dynamite, barrel
    Route.post(':id/turn', 'PlayController.turn')
    Route.post(':id/turn/:actionId', 'PlayController.turnAction')
    Route.post(':id/take', 'PlayController.takeCard')
    Route.post(':id/discard', 'PlayController.discard')
    Route.post(':id/react', 'PlayController.react')

    Route.post(':id/leave', 'PlayController.leave')
    Route.post(':id/kick/:userId', 'PlayController.kick')
  })
  .prefix('rooms')
  .middleware(['auth'])

// user auth chat
Route
  .group(() => {
    Route.post('', 'ChatController.postMessage')
  })
  .prefix('chat')
  .middleware(['auth'])
