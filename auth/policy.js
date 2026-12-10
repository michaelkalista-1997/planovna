export function allowedTeacher(user) {
  return typeof user?.email === 'string' && /^[^@\s]+@ssps\.cz$/i.test(user.email) && user.email_verified === true && user.firebase?.sign_in_provider === 'password';
}
