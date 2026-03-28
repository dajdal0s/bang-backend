const { trimObjectValues } = require('./data.utils');
const { createUser, findUser } = require('../db/user');

async function generateToken(user, auth) {
  const token = await auth.generate(user);

  Object.assign(user, token);
  return user;
}

async function registerUser(data, auth) {
  trimObjectValues(data)

  const { username } = data

  if (!username) {
    throw new Error('Username is required')
  }

  try {
    const user = await createUser(data)
    const userWithToken = await generateToken(user, auth)
    const cleanUser = await findUser(user.id)
    return [userWithToken, cleanUser]
  } catch (e) {
    console.error(e)
  }
}

async function login(data, auth, userId) {
  const { username, password } = data;

  try {
    const user = await findUser(userId);

    let isAuthenticated
    if (!password) {
      isAuthenticated = user.password === null
    } else {
      isAuthenticated = await auth.attempt(username, password)
    }

    if (isAuthenticated) {
      if (user.isDisconnected) {
        user.isDisconnected = false
        await user.save()
      }
      return generateToken(user, auth)
    }
  } catch (e) {
    console.error(e)
    throw new Error('Can\'t login the user')
  }
}

module.exports = {
  generateToken,
  login,
  registerUser
};
