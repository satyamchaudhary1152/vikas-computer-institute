import mongoose from 'mongoose';

const installmentSchema = new mongoose.Schema({
  label: { type: String, required: true, trim: true, maxlength: 100 },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  dueDate: { type: Date, required: true },
});

const feeStructureSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, unique: true },
  totalAmountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  installments: { type: [installmentSchema], validate: { validator: (items) => items.length > 0 } },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

feeStructureSchema.pre('validate', function validateInstallments() {
  const sum = this.installments.reduce((total, item) => total + item.amountPaise, 0);
  if (sum !== this.totalAmountPaise) this.invalidate('installments', 'Installment amounts must equal the total course fee');
});

export default mongoose.model('FeeStructure', feeStructureSchema);
