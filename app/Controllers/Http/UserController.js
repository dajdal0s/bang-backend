'use strict';

const User = use('App/Models/User');

const { generateToken } = require('../../utils/auth.utils');
const { trimObjectValues } = require('../../utils/data.utils');
const { createUser, getUserWithCharacter } = require('../../db/user');

class UserController {
  async register ({ request, auth, response }) {
    const data = request.only(['username', 'password'])
    trimObjectValues(data)

    const { username, password } = data

    if (!username || !password) {
      return response.badRequest('Fill all the required fields')
    }

    try {
      const user = await createUser(data)
      const userWithToken = await generateToken(user, auth)
      return response.created(userWithToken);
    } catch (e) {
      console.error(e)
    }
  }

  async select ({ auth }) {
    try {
      return getUserWithCharacter(auth.user.id)
    } catch(e) {
      console.error(e)
      throw e
    }
  }
}

module.exports = UserController
