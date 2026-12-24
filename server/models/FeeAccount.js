import mongoose from 'mongoose';

const installmentSchema = new mongoose.Schema({
  label: { type: String, required: true, trim: true, maxlength: 100 },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  dueDate: { type: Date, required: true },
});

const paymentSchema = new mongoose.Schema({
  receiptNo: { type: String, required: true, unique: true },
  requestKey: { type: String, required: true, maxlength: 100 },
  installmentIndex: { type: Number, required: true, min: 0 },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  method: { type: String, enum: ['cash', 'upi', 'bank_transfer', 'card', 'other'], required: true },
  otherMethod: { type: String, trim: true, maxlength: 60, default: '' },
  reference: { type: String, trim: true, maxlength: 120, default: '' },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  recordedAt: { type: Date, required: true, default: Date.now },
});

const feeAccountSchema = new mongoose.Schema({
  enrollmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment', required: true, unique: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  totalAmountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  installments: { type: [installmentSchema], required: true },
  payments: { type: [paymentSchema], default: [] },
}, { timestamps: true });

feeAccountSchema.index({ batchId: 1, studentId: 1 });
export default mongoose.model('FeeAccount', feeAccountSchema);
