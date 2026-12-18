// The studio's built-in admin account, used for the FIRST sign-in only.
//
// This is a one-way scrypt hash, not the password. The password itself is not
// stored anywhere in the code, the repository or Netlify, and cannot be recovered from this value.
// At the first sign-in the studio requires a new password, which it stores
// (hashed) in Netlify Blobs. After that, this value is no longer used.
//
// To reset a forgotten studio password: run `npm run cms:setup`, paste the new
// hash below, commit and push. A changed value replaces the stored password once,
// signs everyone out, and the studio again asks for a new password at sign-in.
//
// (Optional) CMS_ADMIN_USERNAME / CMS_ADMIN_PASSWORD_HASH in Netlify override these.
export const DEFAULT_ADMIN = {
  username: 'Admin',
  passwordHash: 'scrypt$32768$8$1$JqcLky9cQV21D9y+liCRbA==$ceqEDFRw/JxTEgXx6lY6YoDt0nVFOwKpo6TDe+for14BWuxcmwYyqX42Q5AMGhNqyJ0RmzbiyHtKQkKZAqjpEw==',
};
