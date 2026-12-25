import mongoose from 'mongoose'
const { Schema, model } = mongoose
export const User = model('User', new Schema({
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true }
}))
export const Task = model('Task', new Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: '', maxlength: 2000 },
  completed: { type: Boolean, default: false },
  priority: { type: String, enum: ['Low','Medium','High'], default: 'Medium', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true }
}, { timestamps: true }))
