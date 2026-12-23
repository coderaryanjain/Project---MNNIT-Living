// What each reader is allowed to see. Nothing leaves the server except through these.
export const meView = (user, config) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  collegeEmail: user.collegeEmail ?? '',
  verified: Boolean(user.collegeEmail),
  course: user.course,
  year: user.year,
  spot: user.spot,
  emailAlerts: user.emailAlerts,
  admin: config.admins.includes(user.email),
});
