export function buildNotificationItems(user, guidance, collaborations) {
  if (!user) return []
  return [
    ...guidance
      .filter(item => item.requester?.id === user.id || item.faculty?.id === user.id)
      .map(item => ({
        key: `g-${item.id}-${item.status}`,
        kind: 'guidance',
        title: `Consultation request ${item.status}`,
        text: `${item.topic} · ${item.requester?.full_name} → ${item.faculty?.full_name}`,
        time: item.created_at,
        to: `/requests#consultation-${item.id}`,
      })),
    ...(user.role === 'faculty' ? collaborations
      .filter(item => item.author?.id === user.id)
      .map(item => ({
        key: `c-${item.id}`,
        kind: 'collaboration',
        title: 'Collaboration request published',
        text: item.title,
        time: item.created_at,
        to: `/collaborations#collaboration-${item.id}`,
      })) : []),
    {
      key: 'welcome',
      kind: 'welcome',
      title: 'Welcome to CampusBridge',
      text: 'Your academic network brings students, faculty, and alumni together across campuses.',
      time: user.created_at,
      to: '/',
    },
  ]
}
