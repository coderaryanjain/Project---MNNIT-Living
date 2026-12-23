export const isAdmin = (config, user) => Boolean(user && config.admins.includes(user.email));
