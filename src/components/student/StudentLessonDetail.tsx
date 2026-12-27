import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../../lib/api';
import { Lesson } from '../../types/lms';
import { ProtectedVideoPlayer } from './ProtectedVideoPlayer';

export function StudentLessonDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let mounted = true;
    setLoading(true);
    setError(null);

    apiFetch<{ lesson: Lesson }>(`/api/student/lessons/${encodeURIComponent(id)}`)
      .then((res) => {
        if (mounted) setLesson(res.lesson);
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Unable to load lesson.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-40 bg-white border border-[#E4E4E7] rounded-sm animate-pulse" />
        <div className="aspect-video w-full max-w-4xl bg-[#0A0A0A]/80 rounded-sm animate-pulse" />
      </div>
    );
  }

  if (error || !lesson) {
    return (
      <div className="bg-white border border-[#D81B60] rounded-sm p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-[#0A0A0A]">
          {error || 'Lesson unavailable'}
        </p>
        <button
          type="button"
          onClick={() => navigate('/recordings')}
          className="px-4 py-2 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] rounded-sm cursor-pointer"
        >
          Return to Recordings
        </button>
      </div>
    );
  }

  return (
    <ProtectedVideoPlayer
      lesson={lesson}
      batchName={lesson.batch_name || 'Enrolled Batch'}
      onBack={() => navigate('/recordings')}
    />
  );
}
