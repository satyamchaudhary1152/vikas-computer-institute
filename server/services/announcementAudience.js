import Enrollment from '../models/Enrollment.js';
import TeacherAssignment from '../models/TeacherAssignment.js';
import User from '../models/User.js';

export async function announcementFilterForUser(user) {
  if (user.role === 'owner' || user.role === 'admin') return {};
  const batchIds = user.role === 'teacher'
    ? await TeacherAssignment.distinct('batchId', { teacherId: user._id, status: 'active' })
    : await Enrollment.distinct('batchId', { studentId: user._id, status: 'active' });
  return {
    isPublished: true,
    $and: [
      { $or: [{ targetRoles: user.role }, { targetRoles: { $exists: false } }] },
      {
        $or: [
          { batchIds: { $exists: false } },
          { batchIds: { $size: 0 } },
          { batchIds: { $in: batchIds } },
        ],
      },
    ],
  };
}

export async function announcementRecipients(announcement) {
  const roles = announcement.targetRoles?.length ? announcement.targetRoles : ['teacher', 'student'];
  const batchIds = announcement.batchIds || [];
  const candidates = [];
  for (const role of roles) {
    if (batchIds.length && role === 'teacher') {
      const teacherIds = await TeacherAssignment.distinct('teacherId', { batchId: { $in: batchIds }, status: 'active' });
      candidates.push(...teacherIds);
    } else if (batchIds.length && role === 'student') {
      const studentIds = await Enrollment.distinct('studentId', { batchId: { $in: batchIds }, status: 'active' });
      candidates.push(...studentIds);
    } else {
      candidates.push(...await User.distinct('_id', { role, isActive: true }));
    }
  }
  const uniqueIds = [...new Set(candidates.map(String))];
  return User.find({ _id: { $in: uniqueIds }, role: { $in: roles }, isActive: true });
}
