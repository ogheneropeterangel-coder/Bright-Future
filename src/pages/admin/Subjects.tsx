import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Subject } from '../../types';
import { 
  Plus, 
  Edit2, 
  Trash2, 
  X,
  Loader2,
  BookOpen
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';

export default function Subjects() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isExamOfficer = profile?.role === 'exam_officer';
  const canManage = isAdmin || isExamOfficer;

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);

  const [formData, setFormData] = useState({
    subject_name: '',
  });

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      const { data, error } = await supabase.from('subjects').select('*').order('subject_name');
      if (error) throw error;
      setSubjects(data || []);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) {
      toast.error('Only administrators and exam officers can manage subjects');
      return;
    }
    setIsSubmitting(true);

    try {
      if (editingSubject) {
        const { error } = await supabase
          .from('subjects')
          .update({ subject_name: formData.subject_name })
          .eq('id', editingSubject.id);
        if (error) throw error;
        toast.success('Subject updated successfully');
      } else {
        const { error } = await supabase.from('subjects').insert([{
          subject_name: formData.subject_name,
        }]);
        if (error) throw error;
        toast.success('Subject added successfully');
      }

      setIsModalOpen(false);
      setEditingSubject(null);
      setFormData({ subject_name: '' });
      fetchData();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [subjectToDelete, setSubjectToDelete] = useState<number | null>(null);

  async function handleDelete(id: number) {
    if (!canManage) {
      toast.error('Only administrators and exam officers can delete subjects');
      return;
    }
    
    setIsSubmitting(true);
    try {
      const { error } = await supabase.from('subjects').delete().eq('id', id);
      if (error) throw error;
      toast.success('Subject deleted');
      if (editingSubject?.id === id) {
        setIsModalOpen(false);
        setEditingSubject(null);
      }
      setIsDeleteModalOpen(false);
      setSubjectToDelete(null);
      fetchData();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleEdit = (subject: Subject) => {
    setEditingSubject(subject);
    setFormData({ subject_name: subject.subject_name });
    setIsModalOpen(true);
  };

  const openAddModal = () => {
    setEditingSubject(null);
    setFormData({ subject_name: '' });
    setIsModalOpen(true);
  };

  return (
    <div className="space-y-6 pb-8">
      <Toaster position="top-right" />
      
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B] tracking-tight">Subjects Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">Define the curriculum subjects taught across grade levels.</p>
        </div>
        {canManage && (
          <button 
            onClick={openAddModal}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] transition-colors text-xs font-semibold w-fit"
          >
            <Plus className="w-4 h-4" />
            Add Subject
          </button>
        )}
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {loading ? (
          [1,2,3,4].map(i => <div key={i} className="h-20 bg-white rounded-xl border border-slate-200"></div>)
        ) : subjects.length === 0 ? (
          <div className="col-span-full py-12 text-center text-sm text-slate-500 bg-white rounded-xl border border-slate-200">No subjects defined yet.</div>
        ) : (
          subjects.map((subject) => (
            <div key={subject.id} className="bg-white p-4 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 bg-blue-50 border border-blue-100 rounded-lg flex items-center justify-center text-[#1B4FD8] shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <span className="font-semibold text-sm text-[#1E293B] truncate">{subject.subject_name}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {canManage && (
                  <>
                    <button 
                      onClick={() => handleEdit(subject)}
                      className="p-1.5 text-slate-400 hover:text-[#1B4FD8] hover:bg-blue-50 rounded-lg transition-colors"
                      title="Edit Subject"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button 
                      onClick={() => {
                        setSubjectToDelete(subject.id);
                        setIsDeleteModalOpen(true);
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      title="Delete Subject"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add/Edit Subject Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-lg font-bold text-[#1E293B]">
                {editingSubject ? 'Edit Subject' : 'Add New Subject'}
              </h2>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Subject Name</label>
                <input
                  required
                  type="text"
                  value={formData.subject_name}
                  onChange={(e) => setFormData({...formData, subject_name: e.target.value})}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#1B4FD8] focus:ring-2 focus:ring-[#1B4FD8]/15 outline-none"
                  placeholder="e.g. Mathematics"
                />
              </div>
              <div className="flex justify-between items-center pt-3 border-t border-slate-100">
                {editingSubject && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubjectToDelete(editingSubject.id);
                      setIsDeleteModalOpen(true);
                    }}
                    className="px-3 py-2 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors flex items-center gap-1.5 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
                <div className="flex gap-2.5 ml-auto">
                  <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold">Cancel</button>
                  <button type="submit" disabled={isSubmitting} className="px-5 py-2 bg-[#1B4FD8] text-white rounded-lg hover:bg-[#1846C2] disabled:opacity-70 flex items-center gap-1.5 text-xs font-semibold">
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {editingSubject ? 'Update Subject' : 'Save Subject'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="p-6 text-center">
              <div className="w-12 h-12 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-6 h-6 text-rose-600" />
              </div>
              <h3 className="text-lg font-bold text-[#1E293B] mb-1.5">Delete Subject?</h3>
              <p className="text-sm text-slate-500 mb-6">
                This permanently removes this subject from the curriculum. This cannot be undone.
              </p>
              <div className="flex gap-2.5">
                <button
                  onClick={() => {
                    setIsDeleteModalOpen(false);
                    setSubjectToDelete(null);
                  }}
                  className="flex-1 px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg transition-colors text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  onClick={() => subjectToDelete && handleDelete(subjectToDelete)}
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
