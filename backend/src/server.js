import 'dotenv/config'
import { app } from './app.js'

const port = process.env.PORT || 5000
const secret = process.env.JWT_SECRET

if (!process.env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL in backend/.env')
}

if (!secret || secret.trim().length < 32) {
  throw new Error('JWT_SECRET must contain at least 32 characters')
}

app.listen(port, () => {
  console.log(`Server running on port ${port}`)
})
