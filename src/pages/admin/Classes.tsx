import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Class, Profile, Subject } from '../../types';
import { 
  Plus, 
  Edit2, 
  Trash2, 
  X,
  Loader2,
  School,
  BookOpen,
  User
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';

export default function Classes() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isExamOfficer = profile?.role === 'exam_officer';
  const canManage = isAdmin || isExamOfficer;

  const [classes, setClasses] = useState<Class[]>([]);
  const [teachers, setTeachers] = useState<Profile[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isAssignTeachersModalOpen, setIsAssignTeachersModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);

  const [editingClass, setEditingClass] = useState<Class | null>(null);

  const [formData, setFormData] = useState({
    class_name: '',
    teacher_id: '',
  });

  const [assignData, setAssignData] = useState({
    subject_ids: [] as number[],
    teacher_ids: [] as string[],
  });

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      const [classesRes, teachersRes, subjectsRes] = await Promise.all([
        supabase.from('classes').select('*, teacher:profiles!teacher_id(*)').order('class_name'),
        supabase.from('profiles').select('*').eq('role', 'teacher').order('name'),
        supabase.from('subjects').select('*').order('subject_name'),
      ]);

      if (classesRes.error) throw classesRes.error;
      if (teachersRes.error) throw teachersRes.error;
      if (subjectsRes.error) throw subjectsRes.error;

      setClasses(classesRes.data || []);
      setTeachers(teachersRes.data || []);
      setSubjects(subjectsRes.data || []);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) {
      toast.error('Only administrators and exam officers can manage classes');
      return;
    }
    setIsSubmitting(true);

    try {
      if (editingClass) {
        const { error } = await supabase
          .from('classes')
          .update({
            class_name: formData.class_name,
            teacher_id: formData.teacher_id || null,
          })
          .eq('id', editingClass.id);
        if (error) throw error;
        toast.success('Class updated successfully');
      } else {
        const { error } = await supabase.from('classes').insert([{
          class_name: formData.class_name,
          teacher_id: formData.teacher_id || null,
        }]);
        if (error) throw error;
        toast.success('Class created successfully');
      }

      setIsModalOpen(false);
      setEditingClass(null);
      setFormData({ class_name: '', teacher_id: '' });
      fetchData();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAssignSubjects(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) {
      toast.error('Only administrators and exam officers can assign subjects to classes');
      return;
    }
    if (!selectedClass) return;
    setIsSubmitting(true);

    try {
      // 1. Delete existing assignments
      await supabase.from('class_subjects').delete().eq('class_id', selectedClass.id);

      // 2. Insert new assignments
      const assignments = assignData.subject_ids.map(sid => ({
        class_id: selectedClass.id,
        subject_id: sid
      }));

      if (assignments.length > 0) {
        const { error } = await supabase.from('class_subjects').insert(assignments);
        if (error) throw error;
      }

      toast.success('Subjects assigned successfully');
      setIsAssignModalOpen(false);
      setSelectedClass(null);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [classToDelete, setClassToDelete] = useState<number | null>(null);

  async function deleteClass(id: number) {
    if (!canManage) {
      toast.error('Only administrators and exam officers can delete classes');
      return;
    }
    
    setIsSubmitting(true);
    try {
      const { error } = await supabase.from('classes').delete().eq('id', id);
      if (error) throw error;
      toast.success('Class deleted successfully');
      if (editingClass?.id === id) {
        setIsModalOpen(false);
        setEditingClass(null);
      }
      setIsDeleteModalOpen(false);
      setClassToDelete(null);
      fetchData();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleEdit = (cls: Class) => {
    setEditingClass(cls);
    setFormData({
      class_name: cls.class_name,
      teacher_id: cls.teacher_id || '',
    });
    setIsModalOpen(true);
  };

  const openAddModal = () => {
    setEditingClass(null);
    setFormData({ class_name: '', teacher_id: '' });
    setIsModalOpen(true);
  };

  async function openAssignModal(cls: Class) {
    setSelectedClass(cls);
    const { data } = await supabase.from('class_subjects').select('subject_id').eq('class_id', cls.id);
    setAssignData({
      ...assignData,
      subject_ids: data?.map(d => d.subject_id) || []
    });
    setIsAssignModalOpen(true);
  }

  async function openAssignTeachersModal(cls: Class) {
    setSelectedClass(cls);
    const { data } = await supabase.from('teacher_classes').select('teacher_id').eq('class_id', cls.id);
    setAssignData({
      ...assignData,
      teacher_ids: data?.map(d => d.teacher_id) || []
    });
    setIsAssignTeachersModalOpen(true);
  }

  async function handleAssignTeachers(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) {
      toast.error('Only administrators and exam officers can assign teachers to classes');
      return;
    }
    if (!selectedClass) return;
    setIsSubmitting(true);

    try {
      // 1. Delete existing assignments
      await supabase.from('teacher_classes').delete().eq('class_id', selectedClass.id);

      // 2. Insert new assignments
      const assignments = assignData.teacher_ids.map(tid => ({
        class_id: selectedClass.id,
        teacher_id: tid
      }));

      if (assignments.length > 0) {
        const { error } = await supabase.from('teacher_classes').insert(assignments);
        if (error) throw error;
      }

      toast.success('Teachers assigned successfully');
      setIsAssignTeachersModalOpen(false);
      setSelectedClass(null);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      <Toaster position="top-right" />
      
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Classes Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">Organize grade levels, form teachers, and subject allocations.</p>
        </div>
        {canManage && (
          <button 
            onClick={openAddModal}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] transition-colors text-xs font-semibold w-fit"
          >
            <Plus className="w-4 h-4" />
            Add Class
          </button>
        )}
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {loading ? (
          [1,2,3].map(i => <div key={i} className="h-44 bg-white rounded-xl border border-slate-200"></div>)
        ) : classes.length === 0 ? (
          <div className="col-span-full py-12 text-center text-sm text-slate-500 bg-white rounded-xl border border-slate-200">No classes found.</div>
        ) : (
          classes.map((cls) => (
            <div key={cls.id} className="bg-white p-5 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between mb-4">
                  <div className="w-10 h-10 bg-blue-50 border border-blue-100 rounded-lg flex items-center justify-center text-[#1B4FD8]">
                    <School className="w-5 h-5" />
                  </div>
                  <div className="flex items-center gap-1">
                    {canManage && (
                      <>
                        <button 
                          onClick={() => handleEdit(cls)}
                          className="p-1.5 text-slate-400 hover:text-[#1B4FD8] hover:bg-blue-50 rounded-lg transition-colors"
                          title="Edit Class"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => {
                            setClassToDelete(cls.id);
                            setIsDeleteModalOpen(true);
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          title="Delete Class"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <h3 className="text-lg font-bold text-[#1E293B] mb-1">{cls.class_name}</h3>
                <div className="flex items-center gap-1.5 text-slate-500 text-xs mb-4">
                  <User className="w-3.5 h-3.5" />
                  <span>Form Teacher: <strong className="text-slate-700 font-medium">{cls.teacher?.name || 'Unassigned'}</strong></span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-slate-100">
                <button 
                  onClick={() => openAssignModal(cls)}
                  className="py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#1B4FD8]" />
                  Subjects
                </button>
                <button 
                  onClick={() => openAssignTeachersModal(cls)}
                  className="py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                >
                  <User className="w-3.5 h-3.5 text-[#16A34A]" />
                  Teachers
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add Class Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-lg font-bold text-[#1E293B]">
                {editingClass ? `Edit Class: ${editingClass.class_name}` : 'Add New Class'}
              </h2>
              <button 
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingClass(null);
                }} 
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Class Name</label>
                <input
                  required
                  type="text"
                  value={formData.class_name}
                  onChange={(e) => setFormData({...formData, class_name: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                  placeholder="e.g. JSS 1A"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Class Teacher</label>
                <select
                  value={formData.teacher_id}
                  onChange={(e) => setFormData({...formData, teacher_id: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                >
                  <option value="">Select Teacher</option>
                  {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div className="flex justify-between items-center pt-3 border-t border-slate-100">
                {editingClass && (
                  <button
                    type="button"
                    onClick={() => {
                      setClassToDelete(editingClass.id);
                      setIsDeleteModalOpen(true);
                    }}
                    className="px-3 py-2 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors flex items-center gap-1.5 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
                <div className="flex gap-2.5 ml-auto">
                  <button 
                    type="button" 
                    onClick={() => {
                      setIsModalOpen(false);
                      setEditingClass(null);
                    }} 
                    className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={isSubmitting} className="px-5 py-2 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] disabled:opacity-70 flex items-center gap-1.5 text-xs font-semibold">
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {editingClass ? 'Update Class' : 'Save Class'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Subjects Modal */}
      {isAssignModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-lg font-bold text-[#1E293B]">Subjects for {selectedClass?.class_name}</h2>
              <button onClick={() => setIsAssignModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleAssignSubjects} className="p-6 space-y-4">
              <div className="max-h-64 overflow-y-auto space-y-1 p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                {subjects.map(subject => (
                  <label key={subject.id} className="flex items-center gap-2.5 p-2 hover:bg-white rounded-lg cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={assignData.subject_ids.includes(subject.id)}
                      onChange={(e) => {
                        const ids = e.target.checked 
                          ? [...assignData.subject_ids, subject.id]
                          : assignData.subject_ids.filter(id => id !== subject.id);
                        setAssignData({ ...assignData, subject_ids: ids });
                      }}
                      className="w-4 h-4 text-[#1B4FD8] rounded focus:ring-[#1B4FD8]"
                    />
                    <span className="text-sm font-medium text-slate-700">{subject.subject_name}</span>
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button type="button" onClick={() => setIsAssignModalOpen(false)} className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold">Cancel</button>
                <button type="submit" disabled={isSubmitting} className="px-5 py-2 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] disabled:opacity-70 flex items-center gap-1.5 text-xs font-semibold">
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Update Subjects
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Teachers Modal */}
      {isAssignTeachersModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-lg font-bold text-[#1E293B]">Teachers for {selectedClass?.class_name}</h2>
              <button onClick={() => setIsAssignTeachersModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleAssignTeachers} className="p-6 space-y-4">
              <div className="max-h-64 overflow-y-auto space-y-1 p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                {teachers.map(teacher => (
                  <label key={teacher.id} className="flex items-center gap-2.5 p-2 hover:bg-white rounded-lg cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={assignData.teacher_ids.includes(teacher.id)}
                      onChange={(e) => {
                        const ids = e.target.checked 
                          ? [...assignData.teacher_ids, teacher.id]
                          : assignData.teacher_ids.filter(id => id !== teacher.id);
                        setAssignData({ ...assignData, teacher_ids: ids });
                      }}
                      className="w-4 h-4 text-[#1B4FD8] rounded focus:ring-[#1B4FD8]"
                    />
                    <span className="text-sm font-medium text-slate-700">{teacher.name}</span>
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button type="button" onClick={() => setIsAssignTeachersModalOpen(false)} className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold">Cancel</button>
                <button type="submit" disabled={isSubmitting} className="px-5 py-2 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] disabled:opacity-70 flex items-center gap-1.5 text-xs font-semibold">
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Update Teachers
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="p-6 text-center">
              <div className="w-12 h-12 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-6 h-6 text-rose-600" />
              </div>
              <h3 className="text-lg font-bold text-[#1E293B] mb-1.5">Delete Class?</h3>
              <p className="text-sm text-slate-500 mb-6">
                This permanently deletes this class and its student associations. This cannot be undone.
              </p>
              <div className="flex gap-2.5">
                <button
                  onClick={() => {
                    setIsDeleteModalOpen(false);
                    setClassToDelete(null);
                  }}
                  className="flex-1 px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  onClick={() => classToDelete && deleteClass(classToDelete)}
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-2 bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-70 flex items-center justify-center gap-1.5 text-xs font-semibold"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
