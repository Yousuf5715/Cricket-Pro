import React from 'react';
import { motion } from 'motion/react';
import { format } from 'date-fns';
import { Trophy, Calendar, MapPin, Users, Activity, ChevronRight, ChevronLeft, Plus, LogOut, LogIn, UserPlus, BarChart2, BarChart3, List, Layout, Settings, LayoutDashboard, Sparkles, Video, X, Upload, Loader2, Search, Trash2, Sun, Moon, Eye } from 'lucide-react';
import { GoogleGenAI } from "@google/genai";
import Markdown from 'react-markdown';
import { auth, db, storage } from './lib/firebase';
import { onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut, User } from 'firebase/auth';
import { collection, onSnapshot, query, addDoc, serverTimestamp, orderBy, where, doc, updateDoc, getDoc, getDocFromServer, limit, setDoc, getDocs, deleteDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { Tournament, Team, Match, Score, Player, Commentary, UserProfile } from './types';

// --- Error Handling ---

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; errorInfo: string | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    (this as any).state = { hasError: false, errorInfo: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, errorInfo: error.message };
  }

  render() {
    const self = this as any;
    if (self.state.hasError) {
      let message = "Something went wrong.";
      try {
        const info = JSON.parse(self.state.errorInfo || '{}');
        if (info.error?.includes('permission-denied')) {
          message = "You don't have permission to perform this action or view this data.";
        }
      } catch (e) {
        // Not JSON
      }
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <Card className="p-8 max-w-md w-full text-center">
            <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <Activity size={32} />
            </div>
            <h2 className="text-2xl font-bold mb-2">Application Error</h2>
            <p className="text-slate-600 mb-6">{message}</p>
            <Button onClick={() => window.location.reload()}>Reload Application</Button>
          </Card>
        </div>
      );
    }
    return self.props.children;
  }
}
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Components ---

const Button = ({ className, variant = 'primary', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'outline' | 'ghost' }) => {
  const variants = {
    primary: 'bg-brand-accent text-brand-bg hover:opacity-90',
    secondary: 'bg-brand-ink text-brand-bg hover:opacity-90',
    outline: 'border border-brand-border text-brand-ink hover:bg-brand-ink/5',
    ghost: 'text-brand-muted hover:text-brand-ink hover:bg-brand-ink/5',
  };
  return (
    <button
      className={cn(
        'px-4 py-2 rounded-lg font-medium transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none',
        variants[variant],
        className
      )}
      {...props}
    />
  );
};

const Card = ({ children, className, ...props }: { children: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('bg-brand-surface rounded-2xl border border-brand-border shadow-sm overflow-hidden', className)} {...props}>
    {children}
  </div>
);

const Badge = ({ children, variant = 'default', className }: { children: React.ReactNode; variant?: 'default' | 'success' | 'warning' | 'destructive' | 'outline'; className?: string }) => {
  const variants = {
    default: 'bg-brand-ink/10 text-brand-muted',
    success: 'bg-brand-accent/20 text-brand-accent',
    warning: 'bg-amber-500/20 text-amber-500',
    destructive: 'bg-red-500/20 text-red-500',
    outline: 'border border-brand-border text-brand-muted bg-transparent',
  };
  return <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider', variants[variant], className)}>{children}</span>;
};

const UserManagement = ({ userProfile }: { userProfile: UserProfile }) => {
  const [users, setUsers] = React.useState<UserProfile[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const q = query(collection(db, 'users'), orderBy('email'));
    const unsub = onSnapshot(q, (snap) => {
      setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() } as UserProfile)));
      setLoading(false);
    });
    return unsub;
  }, []);

  const handleUpdateRole = async (userId: string, newRole: 'admin' | 'user' | 'superadmin') => {
    try {
      await updateDoc(doc(db, 'users', userId), { role: newRole });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading users...</div>;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl sm:text-2xl font-bold">User Management</h2>
      </div>
      <Card className="divide-y divide-slate-100 overflow-hidden">
        {users.map(u => (
          <div key={u.id} className="p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-slate-100 rounded-full flex-shrink-0 flex items-center justify-center overflow-hidden border border-slate-200">
                {u.photoUrl ? <img src={u.photoUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : <Users size={20} className="text-slate-400" />}
              </div>
              <div className="min-w-0">
                <div className="font-bold text-slate-800 truncate">{u.displayName || 'Anonymous'}</div>
                <div className="text-xs text-slate-500 truncate">{u.email}</div>
              </div>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-3">
              <select 
                value={u.role} 
                onChange={(e) => handleUpdateRole(u.id, e.target.value as any)}
                className="text-sm border border-slate-200 rounded-lg px-2 sm:px-3 py-1.5 outline-none focus:ring-2 focus:ring-emerald-500 bg-white flex-1 sm:flex-none"
                disabled={u.id === userProfile.id}
              >
                <option value="user">User</option>
                <option value="admin">Admin</option>
                <option value="superadmin">Super Admin</option>
              </select>
              <Badge variant={u.role === 'superadmin' ? 'destructive' : u.role === 'admin' ? 'success' : 'default'} className="w-24 text-center justify-center flex-shrink-0">
                {u.role}
              </Badge>
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}

 const LiveMatchCard = ({ match, tournament, teams, onClick }: { match: Match; tournament: Tournament; teams: Team[]; onClick: () => void }) => {
  const team1 = teams.find(t => t.id === match.team1Id);
  const team2 = teams.find(t => t.id === match.team2Id);
  const [latestCommentary, setLatestCommentary] = React.useState<Commentary | null>(null);

  React.useEffect(() => {
    const q = query(
      collection(db, 'tournaments', tournament.id, 'matches', match.id, 'commentary'),
      orderBy('timestamp', 'desc'),
      limit(1)
    );
    const unsub = onSnapshot(q, (snap) => {
      if (!snap.empty) {
        setLatestCommentary({ id: snap.docs[0].id, ...snap.docs[0].data() } as Commentary);
      }
    });
    return unsub;
  }, [match.id, tournament.id]);

  return (
    <div 
      className="glass-card p-4 sm:p-8 cursor-pointer group hover:border-brand-accent/50 transition-all relative overflow-hidden"
      onClick={onClick}
    >
      <div className="absolute top-0 left-0 w-1 sm:w-2 h-full bg-brand-accent animate-pulse" />
      <div className="flex justify-between items-center mb-4 sm:mb-8">
        <div className="flex items-center gap-2">
          <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-red-500 rounded-full animate-pulse" />
          <span className="text-[8px] sm:text-[10px] font-black text-red-500 uppercase tracking-widest">Live Arena</span>
        </div>
        <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-wider truncate max-w-[120px] sm:max-w-[200px]">
          {match.venue}
        </div>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
        <div className="text-center">
          <div className="w-14 h-14 sm:w-24 sm:h-24 bg-brand-bg rounded-xl sm:rounded-3xl mx-auto mb-2 sm:mb-4 flex items-center justify-center overflow-hidden border border-brand-border group-hover:scale-105 transition-transform duration-500 shadow-xl">
            {team1?.logoUrl ? <img src={team1.logoUrl} alt={team1.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : <Users size={24} className="sm:size-10 text-brand-muted" />}
          </div>
          <div className="font-display font-black text-brand-ink uppercase tracking-tight text-[10px] sm:text-lg truncate max-w-[80px] sm:max-w-none">{team1?.name}</div>
          <div className="mt-2 sm:mt-4">
            <div className="text-xl sm:text-4xl font-display font-black text-brand-accent tracking-tighter">
              {match.score1?.runs || 0} / {match.score1?.wickets || 0}
            </div>
            <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted mt-1 uppercase tracking-widest">
              {match.score1?.overs || 0}.{match.score1?.balls || 0} OVS
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center gap-1 sm:gap-2">
          <div className="w-px h-8 sm:h-16 bg-brand-border" />
          <div className="w-6 h-6 sm:w-10 sm:h-10 rounded-full bg-brand-bg border border-brand-border flex items-center justify-center text-[8px] sm:text-[12px] font-black text-brand-muted italic shadow-lg">VS</div>
          <div className="w-px h-8 sm:h-16 bg-brand-border" />
        </div>

        <div className="text-center">
          <div className="w-14 h-14 sm:w-24 sm:h-24 bg-brand-bg rounded-xl sm:rounded-3xl mx-auto mb-2 sm:mb-4 flex items-center justify-center overflow-hidden border border-brand-border group-hover:scale-105 transition-transform duration-500 shadow-xl">
            {team2?.logoUrl ? <img src={team2.logoUrl} alt={team2.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : <Users size={24} className="sm:size-10 text-brand-muted" />}
          </div>
          <div className="font-display font-black text-brand-ink uppercase tracking-tight text-[10px] sm:text-lg truncate max-w-[80px] sm:max-w-none">{team2?.name}</div>
          <div className="mt-2 sm:mt-4">
            <div className="text-xl sm:text-4xl font-display font-black text-brand-accent tracking-tighter">
              {match.score2?.runs || 0} / {match.score2?.wickets || 0}
            </div>
            <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted mt-1 uppercase tracking-widest">
              {match.score2?.overs || 0}.{match.score2?.balls || 0} OVS
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 sm:mt-8 pt-4 sm:pt-6 border-t border-brand-border">
        <div className="flex items-center gap-3 text-brand-accent">
          <Activity size={12} className="sm:size-4 animate-pulse flex-shrink-0" />
          <div className="text-[8px] sm:text-[10px] font-black uppercase tracking-widest truncate italic">
            {latestCommentary ? latestCommentary.comment : (match.summary || "Match in progress...")}
          </div>
        </div>
      </div>
    </div>
  );
};

export default function App() {
  const [user, setUser] = React.useState<User | null>(null);
  const [userProfile, setUserProfile] = React.useState<UserProfile | null>(null);
  const [demoRole, setDemoRole] = React.useState<'superadmin' | 'admin' | 'user' | null>(null);
  const [view, setView] = React.useState<'dashboard' | 'tournament' | 'live' | 'settings'>('dashboard');
  const [tournaments, setTournaments] = React.useState<Tournament[]>([]);
  const [selectedTournament, setSelectedTournament] = React.useState<Tournament | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [showCreateModal, setShowCreateModal] = React.useState(false);
  const [selectedFormat, setSelectedFormat] = React.useState('20');
  const [customOvers, setCustomOvers] = React.useState('');
  const [tournamentType, setTournamentType] = React.useState<'league' | 'group-wise'>('league');
  const [groupsInput, setGroupsInput] = React.useState('');
  const [allAdmins, setAllAdmins] = React.useState<UserProfile[]>([]);
  const [darkMode, setDarkMode] = React.useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('darkMode');
      if (saved !== null) return saved === 'true';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
  });

  React.useEffect(() => {
    const root = window.document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('darkMode', darkMode.toString());
  }, [darkMode]);

  const isSuperAdmin = demoRole ? demoRole === 'superadmin' : (userProfile?.role === 'superadmin' || user?.email === 'youali5715@gmail.com');
  const isAdmin = demoRole ? (demoRole === 'admin' || demoRole === 'superadmin') : (userProfile?.role === 'admin' || userProfile?.role === 'superadmin' || user?.email === 'youali5715@gmail.com');

  React.useEffect(() => {
    if (isSuperAdmin) {
      const q = query(collection(db, 'users'), where('role', 'in', ['admin', 'superadmin']));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        setAllAdmins(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as UserProfile)));
      });
      return unsubscribe;
    }
  }, [isSuperAdmin]);

  // Deep Linking: Sync URL with state
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tId = params.get('tournamentId');
    if (tId && tournaments.length > 0) {
      const t = tournaments.find(t => t.id === tId);
      if (t) {
        setSelectedTournament(t);
        setView('tournament');
      }
    }
  }, [tournaments]);

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedTournament) {
      url.searchParams.set('tournamentId', selectedTournament.id);
    } else {
      url.searchParams.delete('tournamentId');
      url.searchParams.delete('matchId');
      url.searchParams.delete('tab');
    }
    window.history.pushState({}, '', url.toString());
  }, [selectedTournament]);

  React.useEffect(() => {
    const testConnection = async () => {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    };
    testConnection();

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setUser(user);
      if (user) {
        try {
          const userRef = doc(db, 'users', user.uid);
          const userSnap = await getDoc(userRef);
          if (userSnap.exists()) {
            setUserProfile({ id: userSnap.id, ...userSnap.data() } as UserProfile);
          } else {
            const isHardcodedAdmin = user.email === 'youali5715@gmail.com';
            const newProfile: UserProfile = {
              id: user.uid,
              email: user.email || '',
              role: isHardcodedAdmin ? 'superadmin' : 'user',
              displayName: user.displayName || '',
              photoUrl: user.photoURL || '',
            };
            await setDoc(userRef, newProfile);
            setUserProfile(newProfile);
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
        }
      } else {
        setUserProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  React.useEffect(() => {
    const q = query(collection(db, 'tournaments'), orderBy('startDate', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Tournament));
      setTournaments(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'tournaments');
    });
    return unsubscribe;
  }, []);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error('Login failed', error);
    }
  };

  const handleCreateTournament = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !userProfile) return;
    if (!isAdmin) {
      alert('Only admins can create tournaments.');
      return;
    }
    const formData = new FormData(e.currentTarget);
    const overs = selectedFormat === 'custom' ? Number(customOvers) : Number(selectedFormat);
    const groups = tournamentType === 'group-wise' ? groupsInput.split(',').map(g => g.trim()).filter(g => g) : [];
    const newTournament = {
      name: formData.get('name') as string,
      location: formData.get('location') as string,
      startDate: formData.get('startDate') as string,
      endDate: formData.get('endDate') as string,
      overs: overs,
      type: tournamentType,
      groups: groups,
      status: formData.get('status') as string || 'upcoming',
      organizerId: (isSuperAdmin ? formData.get('organizerId') : user.uid) as string,
      coOrganizers: [],
      createdAt: serverTimestamp(),
    };
    try {
      await addDoc(collection(db, 'tournaments'), newTournament);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'tournaments');
    }
    setShowCreateModal(false);
  };

  if (loading) return <div className="h-screen flex items-center justify-center bg-brand-bg text-brand-ink font-mono">LOADING_SYSTEM_RESOURCES...</div>;

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-brand-bg text-brand-ink font-sans selection:bg-brand-accent selection:text-brand-bg">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-brand-bg/80 backdrop-blur-xl border-b border-brand-border">
        <div className="max-w-7xl mx-auto px-4 h-16 sm:h-20 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-4 cursor-pointer group" onClick={() => setView('dashboard')}>
            <div className="relative">
              <div className="w-10 h-10 sm:w-12 sm:h-12 bg-brand-accent rounded-xl sm:rounded-2xl flex items-center justify-center text-brand-bg shadow-[0_0_30px_rgba(16,185,129,0.4)] group-hover:scale-110 group-hover:rotate-3 transition-all duration-500">
                <Trophy size={24} className="sm:w-7 sm:h-7" strokeWidth={2.5} />
              </div>
              <div className="absolute -top-1 -right-1 w-3.5 h-3.5 sm:w-4 sm:h-4 bg-brand-bg rounded-full border-2 border-brand-accent flex items-center justify-center">
                <div className="w-1 h-1 sm:w-1.5 sm:h-1.5 bg-brand-accent rounded-full animate-pulse" />
              </div>
            </div>
            <div className="flex flex-col">
              <div className="flex items-baseline gap-0.5 sm:gap-1">
                <span className="font-display font-black text-lg sm:text-2xl tracking-tighter leading-none">CRICKET</span>
                <span className="font-display font-light text-lg sm:text-2xl tracking-tighter leading-none text-brand-accent">PRO</span>
              </div>
              <div className="hidden xs:flex items-center gap-2 mt-0.5 sm:mt-1">
                <span className="text-[6px] sm:text-[8px] font-mono font-black text-brand-muted tracking-[0.2em] sm:tracking-[0.3em] uppercase">Tournament Engine</span>
                <div className="h-px w-2 sm:w-4 bg-brand-border" />
                <span className="text-[6px] sm:text-[8px] font-mono font-bold text-brand-accent uppercase tracking-widest">v2.5</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-6">
            <Button
              variant="ghost"
              onClick={() => setDarkMode(!darkMode)}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center bg-brand-ink/5 border border-brand-border text-brand-muted hover:text-brand-accent transition-all"
              title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {darkMode ? <Sun size={16} className="sm:w-[18px] sm:h-[18px]" /> : <Moon size={16} className="sm:w-[18px] sm:h-[18px]" />}
            </Button>

            <div className="flex items-center gap-1 bg-brand-ink/5 p-1 rounded-xl sm:rounded-2xl border border-brand-border">
              <Button 
                variant="ghost" 
                onClick={() => setView('dashboard')} 
                className={cn(
                  "px-2 sm:px-4 py-1.5 sm:py-2 text-[8px] sm:text-[10px] font-black tracking-widest rounded-lg sm:rounded-xl transition-all flex items-center gap-2",
                  view === 'dashboard' ? "bg-brand-accent text-brand-bg shadow-lg" : "text-brand-muted hover:text-brand-ink"
                )}
                title="Dashboard"
              >
                <LayoutDashboard size={12} className="sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">DASHBOARD</span>
              </Button>
              {user && isSuperAdmin && (
                <Button 
                  variant="ghost" 
                  onClick={() => setView('settings')} 
                  className={cn(
                    "px-2 sm:px-4 py-1.5 sm:py-2 text-[8px] sm:text-[10px] font-black tracking-widest rounded-lg sm:rounded-xl transition-all flex items-center gap-2",
                    view === 'settings' ? "bg-brand-accent text-brand-bg shadow-lg" : "text-brand-muted hover:text-brand-ink"
                  )}
                  title="User Management"
                >
                  <Users size={12} className="sm:w-3.5 sm:h-3.5" />
                  <span className="hidden sm:inline">USERS</span>
                </Button>
              )}
            </div>

            <div className="h-6 sm:h-8 w-px bg-brand-border hidden sm:block" />

            <div className="flex items-center gap-2 sm:gap-3">
              {user && user.email === 'youali5715@gmail.com' && (
                <div className="hidden xs:flex items-center gap-2 bg-brand-ink/5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl border border-brand-border">
                  <span className="hidden lg:block text-[8px] font-black text-brand-muted uppercase tracking-widest">MODE</span>
                  <select 
                    value={demoRole || 'superadmin'} 
                    onChange={(e) => setDemoRole(e.target.value as any)}
                    className="text-[8px] sm:text-[10px] font-black bg-transparent border-none p-0 outline-none focus:ring-0 text-brand-accent cursor-pointer uppercase tracking-wider"
                  >
                    <option value="superadmin">SUPER</option>
                    <option value="admin">ADMIN</option>
                    <option value="user">USER</option>
                  </select>
                </div>
              )}

              {user ? (
                <div className="flex items-center gap-2 sm:gap-3">
                  <div className="flex items-center gap-2 sm:gap-3 pl-2 sm:pl-6 border-l border-brand-border">
                    <div className="hidden sm:block text-right">
                      <div className="text-[8px] font-black text-brand-accent uppercase tracking-[0.2em] leading-none mb-1">{userProfile?.role}</div>
                      <div className="text-xs font-black text-brand-ink leading-none uppercase tracking-tight">{user.displayName?.split(' ')[0]}</div>
                    </div>
                    <div className="relative group cursor-pointer">
                      <img src={user.photoURL || ''} alt="" className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-2xl border-2 border-brand-accent/20 shadow-xl group-hover:border-brand-accent transition-all duration-300" />
                      <div className="absolute -bottom-1 -right-1 w-3 h-3 sm:w-4 sm:h-4 bg-brand-accent rounded-full flex items-center justify-center border-2 border-brand-bg">
                        <Activity size={6} className="sm:w-2 sm:h-2 text-brand-bg" />
                      </div>
                    </div>
                  </div>
                  
                  <Button 
                    variant="ghost" 
                    onClick={() => signOut(auth)} 
                    className="w-8 h-8 sm:w-10 sm:h-10 p-0 flex items-center justify-center rounded-lg sm:rounded-2xl bg-red-500/5 text-red-400 hover:bg-red-500 hover:text-white transition-all duration-300 shadow-lg border border-red-500/10"
                    title="Sign Out"
                  >
                    <LogOut size={16} className="sm:w-[18px] sm:h-[18px]" />
                  </Button>
                </div>
              ) : (
                <Button onClick={handleLogin} className="brutal-button bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg px-4 sm:px-6 py-2 sm:py-3 text-[10px] sm:text-xs font-black tracking-widest">
                  <LogIn size={16} className="sm:w-[18px] sm:h-[18px] mr-1 sm:mr-2" /> SIGN IN
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-12">
        {view === 'dashboard' && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <div className="mb-20">
              <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 sm:mb-12 gap-6">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 bg-brand-accent rounded-full animate-pulse" />
                    <span className="text-[10px] sm:text-xs font-mono font-bold text-brand-accent uppercase tracking-widest">Active Circuit</span>
                  </div>
                  <h2 className="text-3xl sm:text-5xl font-display font-bold tracking-tight uppercase">TOURNAMENTS</h2>
                  <p className="text-brand-muted mt-2 font-medium text-sm sm:text-base">Manage and follow professional cricket events worldwide</p>
                </div>
                {user && isAdmin && (
                  <Button onClick={() => { setSelectedFormat('20'); setCustomOvers(''); setShowCreateModal(true); }} className="brutal-button flex items-center justify-center gap-2 w-full sm:w-auto">
                    <Plus size={20} strokeWidth={3} /> CREATE NEW
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                {tournaments.length > 0 ? tournaments.map((t) => (
                  <div 
                    key={t.id} 
                    className="glass-card group hover:border-brand-accent/50 transition-all duration-500 cursor-pointer overflow-hidden relative"
                    onClick={() => { setSelectedTournament(t); setView('tournament'); }}
                  >
                    <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-30 transition-opacity">
                      <Trophy size={60} className="sm:size-20" />
                    </div>
                    
                    <div className="p-6 sm:p-8 relative z-10">
                      <div className="flex justify-between items-start mb-4 sm:mb-6">
                        <div className={cn(
                          "px-2 sm:px-3 py-1 rounded-full text-[8px] sm:text-[10px] font-black uppercase tracking-widest border",
                          t.status === 'ongoing' ? "bg-brand-accent/10 text-brand-accent border-brand-accent/20" : "bg-brand-ink/5 text-brand-muted border-brand-border"
                        )}>
                          {t.status}
                        </div>
                        <div className="flex items-center gap-1 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted">
                          <div className="w-1 h-1 bg-brand-accent rounded-full" />
                          {t.overs} OVERS
                        </div>
                      </div>
                      
                      <h3 className="text-xl sm:text-2xl font-display font-bold mb-3 sm:mb-4 group-hover:text-brand-accent transition-colors leading-tight">{t.name}</h3>
                      
                      <div className="space-y-2 sm:space-y-3 text-xs sm:text-sm font-medium text-brand-muted">
                        <div className="flex items-center gap-3">
                          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-brand-ink/5 flex items-center justify-center text-brand-accent flex-shrink-0">
                            <MapPin size={14} className="sm:size-4" />
                          </div>
                          <span className="truncate">{t.location}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-brand-ink/5 flex items-center justify-center text-brand-accent flex-shrink-0">
                            <Calendar size={14} className="sm:size-4" />
                          </div>
                          <span className="truncate">{format(new Date(t.startDate), 'MMM d')} - {format(new Date(t.endDate), 'MMM d, yyyy')}</span>
                        </div>
                      </div>

                      <div className="mt-6 sm:mt-8 pt-4 sm:pt-6 border-t border-brand-border flex items-center justify-between group-hover:translate-x-1 transition-transform">
                        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-[0.2em] text-brand-accent">Enter Arena</span>
                        <ChevronRight size={18} className="sm:size-5 text-brand-accent" />
                      </div>
                    </div>
                  </div>
                )) : (
                  <div className="col-span-full py-20 text-center glass-card">
                    <Trophy size={48} className="mx-auto text-brand-muted/20 mb-4" />
                    <p className="text-brand-muted font-medium">No active tournaments found. Check back later!</p>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {view === 'tournament' && selectedTournament && (
          <TournamentDetail 
            tournament={selectedTournament} 
            onBack={() => setView('dashboard')} 
            user={user}
            userProfile={demoRole ? { ...userProfile!, role: demoRole } : userProfile}
            allAdmins={allAdmins}
          />
        )}

        {view === 'settings' && isSuperAdmin && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <Button variant="ghost" onClick={() => setView('dashboard')} className="mb-6 -ml-4">← Back to Dashboard</Button>
            <UserManagement userProfile={userProfile!} />
          </motion.div>
        )}
      </main>

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-brand-bg/60 backdrop-blur-xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            className="glass-card p-6 sm:p-10 w-full max-w-xl shadow-2xl border-brand-border relative max-h-[90vh] overflow-y-auto"
          >
            <div className="absolute top-0 left-0 w-full h-1 bg-brand-accent" />
            
            <div className="flex items-center justify-between mb-8">
              <div>
                <h2 className="text-3xl font-display font-black tracking-tight flex items-center gap-3">
                  <Trophy className="text-brand-accent" size={32} /> NEW TOURNAMENT
                </h2>
                <p className="text-brand-muted mt-1 font-mono text-[10px] tracking-widest uppercase">Initialize a new professional cricket circuit</p>
              </div>
              <Button 
                variant="ghost" 
                onClick={() => setShowCreateModal(false)} 
                className="rounded-xl w-10 h-10 p-0 flex items-center justify-center bg-brand-ink/5 hover:bg-brand-ink/10 text-brand-muted hover:text-brand-ink transition-all"
              >
                <X size={20} />
              </Button>
            </div>

            <form onSubmit={handleCreateTournament} className="space-y-6">
              <div className="space-y-2">
                <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-1">TOURNAMENT NAME</label>
                <div className="relative group">
                  <Trophy className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors" size={18} />
                  <input 
                    name="name" 
                    required 
                    className="w-full bg-brand-bg/50 border border-brand-border rounded-2xl pl-12 pr-6 py-4 text-sm focus:border-brand-accent outline-none transition-all placeholder:text-brand-muted/30" 
                    placeholder="e.g. PREMIER LEAGUE 2026" 
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-1">LOCATION / VENUE</label>
                <div className="relative group">
                  <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors" size={18} />
                  <input 
                    name="location" 
                    required 
                    className="w-full bg-brand-bg/50 border border-brand-border rounded-2xl pl-12 pr-6 py-4 text-sm focus:border-brand-accent outline-none transition-all placeholder:text-brand-muted/30" 
                    placeholder="e.g. LORDS CRICKET GROUND, LONDON" 
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-1">START DATE</label>
                  <div className="relative group">
                    <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors" size={18} />
                    <input 
                      name="startDate" 
                      type="date" 
                      required 
                      className="w-full bg-brand-bg/50 border border-brand-border rounded-2xl pl-12 pr-6 py-4 text-sm focus:border-brand-accent outline-none transition-all appearance-none" 
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-1">END DATE</label>
                  <div className="relative group">
                    <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors" size={18} />
                    <input 
                      name="endDate" 
                      type="date" 
                      required 
                      className="w-full bg-brand-bg/50 border border-brand-border rounded-2xl pl-12 pr-6 py-4 text-sm focus:border-brand-accent outline-none transition-all appearance-none" 
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-1">MATCH FORMAT</label>
                  <div className="relative group">
                    <Activity className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors" size={18} />
                      <select 
                        value={selectedFormat}
                        onChange={(e) => setSelectedFormat(e.target.value)}
                        className="w-full bg-brand-bg/50 border border-brand-border rounded-2xl pl-12 pr-6 py-4 text-sm focus:border-brand-accent outline-none transition-all appearance-none cursor-pointer"
                      >
                        <option value="20">T20 (20 OVERS)</option>
                        <option value="50">ODI (50 OVERS)</option>
                        <option value="10">T10 (10 OVERS)</option>
                        <option value="8">8 OVERS</option>
                        <option value="6">6 OVERS</option>
                        <option value="5">T5 (5 OVERS)</option>
                        <option value="90">TEST (90 OVERS/DAY)</option>
                        <option value="custom">CUSTOM OVERS</option>
                      </select>
                  </div>
                </div>
                {selectedFormat === 'custom' && (
                  <div className="space-y-2">
                    <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-1">CUSTOM OVERS</label>
                    <div className="relative group">
                      <Activity className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors" size={18} />
                      <input 
                        type="number"
                        value={customOvers}
                        onChange={(e) => setCustomOvers(e.target.value)}
                        required
                        className="w-full bg-brand-bg/50 border border-brand-border rounded-2xl pl-12 pr-6 py-4 text-sm focus:border-brand-accent outline-none transition-all placeholder:text-brand-muted/30" 
                        placeholder="ENTER OVERS" 
                      />
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-1">TOURNAMENT TYPE</label>
                  <div className="relative group">
                    <Trophy className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors" size={18} />
                    <select 
                      value={tournamentType}
                      onChange={(e) => setTournamentType(e.target.value as any)}
                      className="w-full bg-brand-bg/50 border border-brand-border rounded-2xl pl-12 pr-6 py-4 text-sm focus:border-brand-accent outline-none transition-all appearance-none cursor-pointer"
                    >
                      <option value="league">LEAGUE (SINGLE TABLE)</option>
                      <option value="group-wise">GROUP-WISE (MULTIPLE GROUPS)</option>
                    </select>
                  </div>
                </div>
                {tournamentType === 'group-wise' && (
                  <div className="space-y-2">
                    <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-1">GROUPS (COMMA SEPARATED)</label>
                    <div className="relative group">
                      <Users className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors" size={18} />
                      <input 
                        value={groupsInput}
                        onChange={(e) => setGroupsInput(e.target.value)}
                        required
                        className="w-full bg-brand-bg/50 border border-brand-border rounded-2xl pl-12 pr-6 py-4 text-sm focus:border-brand-accent outline-none transition-all placeholder:text-brand-muted/30" 
                        placeholder="e.g. GROUP A, GROUP B" 
                      />
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-1">TOURNAMENT STATUS</label>
                  <div className="relative group">
                    <Sparkles className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors" size={18} />
                    <select 
                      name="status" 
                      className="w-full bg-brand-bg/50 border border-brand-border rounded-2xl pl-12 pr-6 py-4 text-sm focus:border-brand-accent outline-none transition-all appearance-none cursor-pointer"
                    >
                      <option value="upcoming">UPCOMING</option>
                      <option value="ongoing">ONGOING</option>
                      <option value="completed">COMPLETED</option>
                    </select>
                  </div>
                </div>
              </div>

              {isSuperAdmin && (
                <div className="space-y-2">
                  <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-1">ASSIGN ORGANIZER (ADMIN)</label>
                  <div className="relative group">
                    <Users className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors" size={18} />
                    <select 
                      name="organizerId" 
                      required
                      defaultValue={user?.uid}
                      className="w-full bg-brand-bg/50 border border-brand-border rounded-2xl pl-12 pr-6 py-4 text-sm focus:border-brand-accent outline-none transition-all appearance-none cursor-pointer"
                    >
                      {allAdmins.map(admin => (
                        <option key={admin.id} value={admin.id}>
                          {admin.displayName || admin.email} ({admin.role.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex gap-4 pt-6">
                <Button 
                  type="button" 
                  variant="ghost" 
                  className="flex-1 py-4 rounded-2xl font-black uppercase tracking-widest text-xs text-brand-muted hover:bg-brand-ink/5 transition-all" 
                  onClick={() => setShowCreateModal(false)}
                >
                  CANCEL
                </Button>
                <Button 
                  type="submit" 
                  className="flex-[2] brutal-button py-4 bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg"
                >
                  INITIALIZE TOURNAMENT
                </Button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
    </ErrorBoundary>
  );
}

// --- Sub-components ---

function MatchDetails({ match, tournament, teams, onBack, onScore, isOrganizer }: { match: Match; tournament: Tournament; teams: Team[]; onBack: () => void; onScore: () => void; isOrganizer: boolean }) {
  const team1 = teams.find(t => t.id === match.team1Id);
  const team2 = teams.find(t => t.id === match.team2Id);
  const tossWinnerTeam = teams.find(t => t.id === match.tossWinner);
  
  const [summary, setSummary] = React.useState<string>(match.summary || '');
  const [loadingSummary, setLoadingSummary] = React.useState(false);
  const [commentary, setCommentary] = React.useState<Commentary[]>([]);

  React.useEffect(() => {
    const q = query(
      collection(db, 'tournaments', tournament.id, 'matches', match.id, 'commentary'),
      orderBy('timestamp', 'desc')
    );
    const unsub = onSnapshot(q, (snap) => {
      setCommentary(snap.docs.map(d => ({ id: d.id, ...d.data() } as Commentary)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `tournaments/${tournament.id}/matches/${match.id}/commentary`);
    });
    return unsub;
  }, [match.id, tournament.id]);

  const generateSummary = async () => {
    if (!process.env.GEMINI_API_KEY) {
      setSummary('Gemini API key is missing. Please configure it in settings.');
      return;
    }
    setLoadingSummary(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const prompt = `
        As a sports journalist, write a brief, exciting summary of a cricket match highlights and key moments.
        Tournament: ${tournament.name}
        Teams: ${team1?.name} vs ${team2?.name}
        Result: ${match.result}
        Score ${team1?.name}: ${match.score1?.runs}/${match.score1?.wickets} in ${match.score1?.overs}.${match.score1?.balls} overs
        Score ${team2?.name}: ${match.score2?.runs}/${match.score2?.wickets} in ${match.score2?.overs}.${match.score2?.balls} overs
        Venue: ${match.venue || 'Unknown'}
        Toss: ${tossWinnerTeam?.name} won and chose to ${match.tossDecision}.
        
        Keep it under 150 words. Use markdown for formatting.
      `;

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
      });

      const generatedText = response.text || 'Could not generate summary.';
      setSummary(generatedText);
      
      // Persist to Firestore
      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
      await updateDoc(matchRef, { summary: generatedText });
    } catch (error) {
      console.error('AI Summary Error:', error);
      setSummary('Failed to generate summary. Please try again later.');
    } finally {
      setLoadingSummary(false);
    }
  };

  React.useEffect(() => {
    if (match.status === 'completed' && !summary && !match.summary) {
      generateSummary();
    }
  }, [match.status]);

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={onBack} className="text-brand-muted hover:text-brand-ink">
            <ChevronLeft size={20} /> <span className="hidden sm:inline">BACK TO TOURNAMENT</span>
          </Button>
          <Button 
            variant="ghost" 
            onClick={() => {
              navigator.clipboard.writeText(window.location.href);
              alert('Link copied to clipboard!');
            }} 
            className="text-brand-accent hover:bg-brand-accent/10 flex items-center gap-2"
          >
            <Sparkles size={18} /> <span className="hidden sm:inline">SHARE MATCH</span>
          </Button>
        </div>
        {isOrganizer && match.status !== 'completed' && (
          <Button onClick={onScore} className="brutal-button bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg">
            <Activity size={18} className="mr-2" /> SCORE MATCH
          </Button>
        )}
      </div>

      {/* Match Header Hero */}
      <div className="glass-card overflow-hidden">
        <div className="h-32 bg-gradient-to-r from-brand-accent/10 to-brand-bg relative">
          <div className="absolute inset-0 bg-[url('https://picsum.photos/seed/stadium/1200/400')] bg-cover bg-center opacity-10 mix-blend-overlay" />
        </div>
        <div className="px-4 sm:px-10 pb-6 sm:pb-10 -mt-12 sm:-mt-16 relative z-10">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 md:gap-12">
            {/* Team 1 */}
            <div className="flex-1 flex flex-col items-center md:items-end text-center md:text-right space-y-2 sm:space-y-4">
              <div className="w-20 h-20 sm:w-32 sm:h-32 bg-brand-bg rounded-full border-2 sm:border-4 border-brand-accent flex items-center justify-center overflow-hidden shadow-2xl">
                {team1?.logoUrl ? (
                  <img src={team1.logoUrl} alt={team1.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <Users size={32} className="text-brand-accent" />
                )}
              </div>
              <h2 className="text-xl sm:text-3xl font-display font-black tracking-tight">{team1?.name || 'Team 1'}</h2>
            </div>

            {/* VS Center */}
            <div className="flex flex-col items-center gap-3 sm:gap-6">
              <div className="px-4 sm:px-6 py-1 sm:py-2 bg-brand-accent text-brand-bg rounded-full text-[8px] sm:text-xs font-black tracking-[0.3em] uppercase shadow-[0_0_20px_rgba(16,185,129,0.3)]">
                {match.status}
              </div>
              <div className="text-brand-accent font-display font-black text-4xl sm:text-6xl italic opacity-20 tracking-tighter">VS</div>
              <div className="text-center space-y-1">
                <div className="text-[8px] sm:text-xs font-mono font-bold text-brand-muted uppercase tracking-widest">{format(new Date(match.date), 'MMMM d, yyyy')}</div>
                <div className="text-xs sm:text-sm font-bold text-brand-ink">{format(new Date(match.date), 'h:mm a')}</div>
              </div>
            </div>

            {/* Team 2 */}
            <div className="flex-1 flex flex-col items-center md:items-start text-center md:text-left space-y-2 sm:space-y-4">
              <div className="w-20 h-20 sm:w-32 sm:h-32 bg-brand-bg rounded-full border-2 sm:border-4 border-brand-accent flex items-center justify-center overflow-hidden shadow-2xl">
                {team2?.logoUrl ? (
                  <img src={team2.logoUrl} alt={team2.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <Users size={32} className="text-brand-accent" />
                )}
              </div>
              <h2 className="text-xl sm:text-3xl font-display font-black tracking-tight">{team2?.name || 'Team 2'}</h2>
            </div>
          </div>

          {match.result && (
            <div className="mt-8 sm:mt-12 pt-6 sm:pt-10 border-t border-brand-border text-center">
              <div className="inline-block px-6 sm:px-10 py-3 sm:py-4 bg-brand-accent/10 text-brand-accent rounded-xl sm:rounded-2xl font-display font-black text-lg sm:text-2xl tracking-tight border border-brand-accent/20">
                {match.result}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {/* Left Column: Match Info & Summary */}
        <div className="md:col-span-2 space-y-8">
          <div className="glass-card p-8">
            <h3 className="text-xs font-mono font-bold text-brand-muted uppercase tracking-[0.2em] mb-8 flex items-center gap-3">
              <Settings size={18} className="text-brand-accent" /> MATCH INFORMATION
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
              <div className="space-y-3">
                <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">VENUE</label>
                <div className="text-xl font-display font-bold flex items-center gap-3">
                  <MapPin size={20} className="text-brand-accent" />
                  {match.venue || 'NOT SPECIFIED'}
                </div>
              </div>
              <div className="space-y-3">
                <label className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">TOSS STATUS</label>
                <div className="text-lg font-medium leading-relaxed">
                  {tossWinnerTeam ? (
                    <>
                      <span className="text-brand-accent font-bold">{tossWinnerTeam.name}</span> WON THE TOSS AND CHOSE TO <span className="text-brand-ink font-bold uppercase">{match.tossDecision}</span> FIRST.
                    </>
                  ) : (
                    <span className="text-brand-muted italic">TOSS DETAILS PENDING</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="glass-card p-8 bg-gradient-to-br from-brand-accent/5 to-transparent border-brand-accent/10">
            <div className="flex items-center justify-between mb-8">
              <h3 className="text-xs font-mono font-bold text-brand-muted uppercase tracking-[0.2em] flex items-center gap-3">
                <Sparkles className="text-brand-accent" size={18} /> AI MATCH SUMMARY
              </h3>
              {summary && !loadingSummary && (
                <Button variant="ghost" onClick={generateSummary} className="text-brand-accent hover:bg-brand-accent/10 text-[10px] font-black tracking-widest">
                  REGENERATE
                </Button>
              )}
            </div>
            
            {loadingSummary ? (
              <div className="flex flex-col items-center justify-center py-16 space-y-6">
                <div className="w-12 h-12 border-4 border-brand-accent/20 border-t-brand-accent rounded-full animate-spin" />
                <p className="text-brand-accent font-mono font-bold text-xs tracking-widest animate-pulse uppercase">ANALYZING MATCH DATA...</p>
              </div>
            ) : summary ? (
              <div className="prose prose-invert max-w-none">
                <div className="text-brand-ink/80 leading-relaxed font-medium">
                  <Markdown>{summary}</Markdown>
                </div>
              </div>
            ) : (
              <div className="text-center py-12 text-brand-muted italic font-medium">
                NO SUMMARY AVAILABLE.
              </div>
            )}
          </div>

          <div className="glass-card p-8">
            <div className="flex items-center justify-between mb-8">
              <h3 className="text-xs font-mono font-bold text-brand-muted uppercase tracking-[0.2em] flex items-center gap-3">
                <Video className="text-brand-accent" size={18} /> MATCH HIGHLIGHTS
              </h3>
              {isOrganizer && match.highlightsUrl && (
                <Button 
                  variant="ghost" 
                  onClick={() => {
                    const url = prompt('Enter Highlights Video URL (YouTube/Vimeo/Direct):', match.highlightsUrl || '');
                    if (url !== null) {
                      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
                      updateDoc(matchRef, { highlightsUrl: url });
                    }
                  }}
                  className="text-brand-accent hover:bg-brand-accent/10 text-[10px] font-black tracking-widest"
                >
                  EDIT LINK
                </Button>
              )}
            </div>

            {match.highlightsUrl ? (
              <div className="aspect-video rounded-2xl overflow-hidden bg-brand-bg shadow-2xl border border-brand-border">
                {match.highlightsUrl.includes('youtube.com') || match.highlightsUrl.includes('youtu.be') ? (
                  <iframe
                    className="w-full h-full"
                    src={`https://www.youtube.com/embed/${match.highlightsUrl.split('v=')[1]?.split('&')[0] || match.highlightsUrl.split('/').pop()}`}
                    title="Match Highlights"
                    frameBorder="0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  ></iframe>
                ) : match.highlightsUrl.includes('vimeo.com') ? (
                  <iframe
                    className="w-full h-full"
                    src={`https://player.vimeo.com/video/${match.highlightsUrl.split('/').pop()}`}
                    title="Match Highlights"
                    frameBorder="0"
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                  ></iframe>
                ) : match.highlightsUrl.match(/\.(mp4|webm|ogg)$/i) || match.highlightsUrl.includes('firebasestorage.googleapis.com') ? (
                  <video
                    className="w-full h-full"
                    controls
                    poster="https://picsum.photos/seed/cricket/1280/720"
                  >
                    <source src={match.highlightsUrl} />
                    Your browser does not support the video tag.
                  </video>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-brand-ink p-10 text-center">
                    <Video size={64} className="text-brand-accent mb-6 opacity-30" />
                    <p className="font-display font-bold text-xl mb-6">VIDEO HIGHLIGHTS AVAILABLE VIA EXTERNAL LINK</p>
                    <a 
                      href={match.highlightsUrl} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="brutal-button bg-brand-accent text-brand-bg px-10 py-4"
                    >
                      WATCH HIGHLIGHTS
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-16 text-brand-muted glass-card border-dashed border-brand-border flex flex-col items-center justify-center space-y-6">
                <Video size={64} className="opacity-10" />
                <p className="font-display font-bold text-xl">NO HIGHLIGHTS AVAILABLE YET</p>
                {isOrganizer && (
                  <Button 
                    onClick={() => {
                      const url = prompt('Enter Highlights Video URL (YouTube/Vimeo/Direct):', '');
                      if (url) {
                        const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
                        updateDoc(matchRef, { highlightsUrl: url });
                      }
                    }}
                    className="brutal-button flex items-center gap-2"
                  >
                    <Plus size={18} strokeWidth={3} /> ADD HIGHLIGHTS LINK
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Score Summary & Commentary */}
        <div className="space-y-8">
          <div className="glass-card p-4 sm:p-8">
            <h3 className="text-xs font-mono font-bold text-brand-muted uppercase tracking-[0.2em] mb-6 sm:mb-8 flex items-center gap-3">
              <BarChart3 size={18} className="text-brand-accent" /> SCORE SUMMARY
            </h3>
            <div className="space-y-6 sm:space-y-10">
              <div className="flex items-center justify-between">
                <div className="space-y-1 sm:space-y-2">
                  <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">{team1?.name}</div>
                  <div className="text-2xl sm:text-4xl font-display font-black tracking-tight">
                    {match.score1?.runs || 0} <span className="text-brand-muted">/</span> {match.score1?.wickets || 0}
                  </div>
                </div>
                <div className="text-right space-y-1">
                  <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">OVERS</div>
                  <div className="text-lg sm:text-xl font-display font-bold text-brand-accent">{match.score1?.overs || 0}.{match.score1?.balls || 0}</div>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <div className="space-y-1 sm:space-y-2">
                  <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">{team2?.name}</div>
                  <div className="text-2xl sm:text-4xl font-display font-black tracking-tight">
                    {match.score2?.runs || 0} <span className="text-brand-muted">/</span> {match.score2?.wickets || 0}
                  </div>
                </div>
                <div className="text-right space-y-1">
                  <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">OVERS</div>
                  <div className="text-lg sm:text-xl font-display font-bold text-brand-accent">{match.score2?.overs || 0}.{match.score2?.balls || 0}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="glass-card p-8">
            <h3 className="text-xs font-mono font-bold text-brand-muted uppercase tracking-[0.2em] mb-8 flex items-center gap-3">
              <Activity size={18} className="text-brand-accent" /> COMMENTARY
            </h3>
            <div className="space-y-4 max-h-[600px] overflow-y-auto pr-4 custom-scrollbar">
              {commentary.length === 0 ? (
                <div className="text-center py-12 text-brand-muted italic font-medium">NO COMMENTARY YET.</div>
              ) : (
                commentary.map((c) => (
                  <div key={c.id} className="flex gap-4 p-5 bg-brand-ink/5 rounded-2xl border border-brand-border hover:border-brand-accent/30 transition-all group">
                    <div className="flex-shrink-0 w-12 h-12 bg-brand-bg rounded-xl flex items-center justify-center font-mono font-black text-xs text-brand-accent border border-brand-accent/20 shadow-lg group-hover:scale-110 transition-transform">
                      {c.over}.{c.ball}
                    </div>
                    <div className="flex-1 space-y-3">
                      <div className="flex items-center gap-2">
                        {c.isWicket ? (
                          <Badge variant="destructive" className="uppercase text-[8px] font-black tracking-widest px-2">WICKET</Badge>
                        ) : c.runs > 0 ? (
                          <Badge className="bg-brand-accent/20 text-brand-accent uppercase text-[8px] font-black tracking-widest px-2 border-brand-accent/30">
                            {c.runs} RUNS
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="uppercase text-[8px] font-black tracking-widest px-2 border-brand-border text-brand-muted">DOT BALL</Badge>
                        )}
                        {c.extras > 0 && (
                          <Badge className="bg-amber-500/20 text-amber-500 uppercase text-[8px] font-black tracking-widest px-2 border-amber-500/30">EXTRA: {c.extras}</Badge>
                        )}
                      </div>
                      <p className="text-brand-ink/90 font-medium text-sm leading-relaxed">{c.comment}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function MatchScorer({ match, tournament, onBack, isOrganizer }: { match: Match; tournament: Tournament; onBack: () => void; isOrganizer: boolean }) {
  const currentInnings = match.currentInnings || 1;
  const currentScoreKey = currentInnings === 2 ? 'score2' : 'score1';
  const [score, setScore] = React.useState<Score>(match[currentScoreKey] || { runs: 0, wickets: 0, overs: 0, balls: 0 });
  
  console.log('MatchScorer Render:', {
    matchId: match.id,
    currentInnings,
    currentScoreKey,
    matchScore1: match.score1,
    matchScore2: match.score2,
    localScore: score
  });

  React.useEffect(() => {
    setScore(match[currentScoreKey] || { runs: 0, wickets: 0, overs: 0, balls: 0 });
    setSelectedBatsman(match.strikerId || '');
    setNonStriker(match.nonStrikerId || '');
    setSelectedBowler(match.currentBowlerId || '');
  }, [match.score1, match.score2, match.strikerId, match.nonStrikerId, match.currentBowlerId, currentInnings]);
  const [players, setPlayers] = React.useState<Player[]>([]);
  const [teams, setTeams] = React.useState<Team[]>([]);
  const [selectedBatsman, setSelectedBatsman] = React.useState<string>(match.strikerId || '');
  const [nonStriker, setNonStriker] = React.useState<string>(match.nonStrikerId || '');
  const [selectedBowler, setSelectedBowler] = React.useState<string>(match.currentBowlerId || '');
  const [venue, setVenue] = React.useState(match.venue || '');
  const [tossWinner, setTossWinner] = React.useState(match.tossWinner || '');
  const [tossDecision, setTossDecision] = React.useState<'bat' | 'bowl' | ''>(match.tossDecision || '');
  const [matchOvers, setMatchOvers] = React.useState(match.overs || tournament.overs);
  const [highlightsUrl, setHighlightsUrl] = React.useState(match.highlightsUrl || '');
  const [isUploadingVideo, setIsUploadingVideo] = React.useState(false);

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      alert('Please upload a valid video file.');
      return;
    }

    setIsUploadingVideo(true);
    try {
      const storageRef = ref(storage, `highlights/${tournament.id}/${match.id}_${Date.now()}_${file.name}`);
      const snapshot = await uploadBytes(storageRef, file);
      const url = await getDownloadURL(snapshot.ref);
      setHighlightsUrl(url);
      
      // Auto-save the URL to Firestore
      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
      await updateDoc(matchRef, { highlightsUrl: url });
      alert('Video uploaded and linked successfully!');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `highlights/${tournament.id}/${match.id}`);
    } finally {
      setIsUploadingVideo(false);
    }
  };

  React.useEffect(() => {
    setVenue(match.venue || '');
    setTossWinner(match.tossWinner || '');
    setTossDecision(match.tossDecision || '');
    setMatchOvers(match.overs || tournament.overs);
    setHighlightsUrl(match.highlightsUrl || '');
  }, [match.venue, match.tossWinner, match.tossDecision, match.highlightsUrl]);

  const [loading, setLoading] = React.useState(false);
  const [showBatsmanModal, setShowBatsmanModal] = React.useState(false);
  const [showBowlerModal, setShowBowlerModal] = React.useState(false);
  const [showInningsDoneModal, setShowInningsDoneModal] = React.useState(false);

  React.useEffect(() => {
    if (match.status === 'completed') return;
    
    // Use match score directly for completion check to avoid race conditions with local state
    // during innings transitions. This ensures the check always uses the score corresponding
    // to the current innings as defined in the match object.
    const activeScore = match[currentScoreKey] || { runs: 0, wickets: 0, overs: 0, balls: 0 };

    const isAllOut = activeScore.wickets >= 10;
    const maxOvers = Number(match.overs || tournament.overs);
    const isOversCompleted = activeScore.overs >= maxOvers;
    
    let targetReached = false;
    if (currentInnings === 2 && match.score1) {
      const target = (match.score1.runs || 0) + 1;
      if (activeScore.runs >= target) {
        targetReached = true;
      }
    }

    if (isAllOut || isOversCompleted || targetReached) {
      setShowInningsDoneModal(true);
    }
  }, [match.score1, match.score2, tournament.overs, match.overs, currentInnings, match.status]);

  React.useEffect(() => {
    const qTeams = query(collection(db, 'tournaments', tournament.id, 'teams'));
    const unsubTeams = onSnapshot(qTeams, (snap) => {
      setTeams(snap.docs.map(d => ({ id: d.id, ...d.data() } as Team)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `tournaments/${tournament.id}/teams`);
    });

    const qPlayers = query(collection(db, 'tournaments', tournament.id, 'players'));
    const unsubPlayers = onSnapshot(qPlayers, (snap) => {
      setPlayers(snap.docs.map(d => ({ id: d.id, ...d.data() } as Player)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `tournaments/${tournament.id}/players`);
    });
    return () => { unsubTeams(); unsubPlayers(); };
  }, [tournament.id]);

  const saveMatchInfo = async () => {
    setLoading(true);
    try {
      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
      await updateDoc(matchRef, {
        venue,
        tossWinner,
        tossDecision,
        overs: Number(matchOvers),
        highlightsUrl
      });
      alert('Match info updated!');
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `tournaments/${tournament.id}/matches/${match.id}`);
    } finally {
      setLoading(false);
    }
  };

  const updateScore = async (runs: number, isWicket: boolean = false, isExtra: boolean = false) => {
    if (!selectedBatsman || !selectedBowler) {
      alert('Please select both a batsman and a bowler before scoring.');
      return;
    }
    setLoading(true);
    let newScore = { ...score };
    newScore.runs += runs;
    if (isWicket) newScore.wickets += 1;
    
    let overEnded = false;
    if (!isExtra) {
      newScore.balls += 1;
      if (newScore.balls === 6) {
        newScore.overs += 1;
        newScore.balls = 0;
        overEnded = true;
      }
    }

    // Check for innings completion
    const isAllOut = newScore.wickets >= 10;
    const maxOvers = Number(match.overs || tournament.overs);
    const isOversCompleted = newScore.overs >= maxOvers;
    
    // Target logic for second innings
    let targetReached = false;
    if (currentInnings === 2 && match.score1) {
      const target = (match.score1.runs || 0) + 1;
      if (newScore.runs >= target) {
        targetReached = true;
      }
    }

    const inningsDone = isAllOut || isOversCompleted || targetReached;

    try {
      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
      
      // Automatic Strike Rotation
      let finalStriker = selectedBatsman;
      let finalNonStriker = nonStriker;

      if (!isWicket) {
        const shouldSwapForRuns = [1, 3, 5].includes(runs);
        
        if (shouldSwapForRuns) {
          [finalStriker, finalNonStriker] = [finalNonStriker, finalStriker];
        }
        
        if (overEnded) {
          [finalStriker, finalNonStriker] = [finalNonStriker, finalStriker];
        }
      } else {
        // If wicket falls, the striker is gone.
        finalStriker = '';
      }

      const playersInInningsKey = currentInnings === 1 ? 'playersInInnings1' : 'playersInInnings2';
      const currentPlayersInInnings = match[playersInInningsKey] || [];
      const updatedPlayersInInnings = Array.from(new Set([...currentPlayersInInnings, selectedBatsman, nonStriker].filter(Boolean)));

      await updateDoc(matchRef, {
        [currentScoreKey]: newScore,
        status: 'live',
        strikerId: finalStriker,
        nonStrikerId: finalNonStriker,
        currentBowlerId: selectedBowler,
        [playersInInningsKey]: updatedPlayersInInnings
      });

      setSelectedBatsman(finalStriker);
      setNonStriker(finalNonStriker);

      // Add Commentary
      const commentaryRef = collection(db, 'tournaments', tournament.id, 'matches', match.id, 'commentary');
      const batsman = players.find(p => p.id === selectedBatsman);
      const bowler = players.find(p => p.id === selectedBowler);
      
      let comment = `${bowler?.name || 'Bowler'} to ${batsman?.name || 'Batsman'}, `;
      if (isWicket) {
        comment += `WICKET! ${runs} runs scored.`;
      } else if (isExtra) {
        comment += `Extra! ${runs} runs.`;
      } else {
        if (runs === 4) comment += `FOUR! Beautiful shot.`;
        else if (runs === 6) comment += `SIX! Over the ropes!`;
        else if (runs === 0) comment += `No run.`;
        else comment += `${runs} runs.`;
      }

      await addDoc(commentaryRef, {
        over: newScore.overs,
        ball: newScore.balls,
        runs,
        isWicket,
        extras: isExtra ? runs : 0,
        comment,
        timestamp: serverTimestamp()
      });

      // Update Player Stats
      if (selectedBatsman) {
        const pRef = doc(db, 'tournaments', tournament.id, 'players', selectedBatsman);
        const pSnap = await getDoc(pRef);
        if (pSnap.exists()) {
          const pData = pSnap.data();
          const isNewInnings = !currentPlayersInInnings.includes(selectedBatsman);
          await updateDoc(pRef, { 
            runs: (pData.runs || 0) + runs,
            ballsFaced: (pData.ballsFaced || 0) + (isExtra ? 0 : 1),
            inningsPlayed: (pData.inningsPlayed || 0) + (isNewInnings ? 1 : 0)
          });
        }
      }
      if (selectedBowler) {
        const pRef = doc(db, 'tournaments', tournament.id, 'players', selectedBowler);
        const pSnap = await getDoc(pRef);
        if (pSnap.exists()) {
          const pData = pSnap.data();
          await updateDoc(pRef, { 
            wickets: (pData.wickets || 0) + (isWicket ? 1 : 0),
            runsConceded: (pData.runsConceded || 0) + runs,
            ballsBowled: (pData.ballsBowled || 0) + (isExtra ? 0 : 1)
          });
        }
      }

      setScore(newScore);

      if (inningsDone) {
        setShowInningsDoneModal(true);
      } else if (isWicket) {
        setShowBatsmanModal(true);
      } else if (overEnded) {
        setShowBowlerModal(true);
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `tournaments/${tournament.id}/matches/${match.id}`);
    } finally {
      setLoading(false);
    }
  };

  const switchInnings = async () => {
    setLoading(true);
    // Reset local state immediately to avoid stale checks during transition
    const nextInnings = currentInnings === 1 ? 2 : 1;
    const nextScore = { runs: 0, wickets: 0, overs: 0, balls: 0 };
    
    setScore(nextScore);
    setSelectedBatsman('');
    setNonStriker('');
    setSelectedBowler('');
    setShowInningsDoneModal(false);

    try {
      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
      const nextScoreKey = nextInnings === 2 ? 'score2' : 'score1';
      
      await updateDoc(matchRef, {
        currentInnings: nextInnings,
        strikerId: '',
        nonStrikerId: '',
        currentBowlerId: '',
        [nextScoreKey]: nextScore
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `tournaments/${tournament.id}/matches/${match.id}`);
    } finally {
      setLoading(false);
    }
  };

  const completeMatch = async () => {
    setLoading(true);
    try {
      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
      
      // Ensure we have the latest scores
      const finalScore1 = currentInnings === 1 ? score : (match.score1 || { runs: 0, wickets: 0, overs: 0, balls: 0 });
      const finalScore2 = currentInnings === 2 ? score : (match.score2 || { runs: 0, wickets: 0, overs: 0, balls: 0 });

      const score1 = finalScore1.runs;
      const score2 = finalScore2.runs;
      const wickets2 = finalScore2.wickets;

      let result = '';
      if (score1 > score2) {
        result = `${teams.find(t => t.id === match.team1Id)?.name} won by ${score1 - score2} runs`;
      } else if (score2 > score1) {
        result = `${teams.find(t => t.id === match.team2Id)?.name} won by ${10 - wickets2} wickets`;
      } else {
        result = 'Match Tied';
      }

      await updateDoc(matchRef, {
        status: 'completed',
        result,
        score1: finalScore1,
        score2: finalScore2
      });

      // Update Team Statistics
      const updateTeamStats = async (teamId: string, runsScored: number, runsConceded: number, ballsFaced: number, ballsBowled: number, isAllOut: boolean, opponentAllOut: boolean) => {
        const teamRef = doc(db, 'tournaments', tournament.id, 'teams', teamId);
        const teamSnap = await getDoc(teamRef);
        if (teamSnap.exists()) {
          const data = teamSnap.data();
          const isWin = runsScored > runsConceded;
          const isLoss = runsScored < runsConceded;
          const isTie = runsScored === runsConceded;

          const totalRunsScored = (data.runsScored || 0) + runsScored;
          const totalRunsConceded = (data.runsConceded || 0) + runsConceded;
          
          // For NRR: If all out, use full quota of overs
          const maxBalls = (match.overs || tournament.overs) * 6;
          const effectiveBallsFaced = isAllOut ? maxBalls : ballsFaced;
          const effectiveBallsBowled = opponentAllOut ? maxBalls : ballsBowled;

          const totalBallsFaced = (data.ballsFaced || 0) + effectiveBallsFaced;
          const totalBallsBowled = (data.ballsBowled || 0) + effectiveBallsBowled;

          // NRR = (Total Runs / Total Overs Faced) - (Total Runs Conceded / Total Overs Bowled)
          const oversFaced = totalBallsFaced / 6;
          const oversBowled = totalBallsBowled / 6;
          const nrr = (oversFaced > 0 && oversBowled > 0) 
            ? (totalRunsScored / oversFaced) - (totalRunsConceded / oversBowled)
            : 0;

          await updateDoc(teamRef, {
            played: (data.played || 0) + 1,
            won: (data.won || 0) + (isWin ? 1 : 0),
            lost: (data.lost || 0) + (isLoss ? 1 : 0),
            points: (data.points || 0) + (isWin ? 2 : (isTie ? 1 : 0)),
            runsScored: totalRunsScored,
            runsConceded: totalRunsConceded,
            ballsFaced: totalBallsFaced,
            ballsBowled: totalBallsBowled,
            nrr: nrr
          });
        }
      };

      const balls1 = finalScore1.overs * 6 + finalScore1.balls;
      const balls2 = finalScore2.overs * 6 + finalScore2.balls;
      const isAllOut1 = finalScore1.wickets >= 10;
      const isAllOut2 = finalScore2.wickets >= 10;

      await updateTeamStats(match.team1Id, score1, score2, balls1, balls2, isAllOut1, isAllOut2);
      await updateTeamStats(match.team2Id, score2, score1, balls2, balls1, isAllOut2, isAllOut1);

      onBack();
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `tournaments/${tournament.id}/matches/${match.id}`);
    } finally {
      setLoading(false);
    }
  };

  const deleteMatch = async () => {
    if (!confirm('Are you sure you want to delete this match and all its commentary? This action cannot be undone.')) return;
    setLoading(true);
    try {
      // 1. Delete Commentary
      const commentarySnapshot = await getDocs(collection(db, 'tournaments', tournament.id, 'matches', match.id, 'commentary'));
      const deleteCommentaryPromises = commentarySnapshot.docs.map(c => deleteDoc(c.ref));
      await Promise.all(deleteCommentaryPromises);

      // 2. Delete Match
      await deleteDoc(doc(db, 'tournaments', tournament.id, 'matches', match.id));
      alert('Match deleted successfully!');
      onBack();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `tournaments/${tournament.id}/matches/${match.id}`);
    } finally {
      setLoading(false);
    }
  };

  const getBattingTeamId = () => {
    if (!match.tossWinner || !match.tossDecision) {
      return currentInnings === 1 ? match.team1Id : match.team2Id;
    }
    
    const tossWinnerBatsFirst = match.tossDecision === 'bat';
    const team1WonToss = match.tossWinner === match.team1Id;
    
    if (currentInnings === 1) {
      if (team1WonToss) {
        return tossWinnerBatsFirst ? match.team1Id : match.team2Id;
      } else {
        return tossWinnerBatsFirst ? match.team2Id : match.team1Id;
      }
    } else {
      if (team1WonToss) {
        return tossWinnerBatsFirst ? match.team2Id : match.team1Id;
      } else {
        return tossWinnerBatsFirst ? match.team1Id : match.team2Id;
      }
    }
  };

  const battingTeamId = getBattingTeamId();
  const bowlingTeamId = battingTeamId === match.team1Id ? match.team2Id : match.team1Id;

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-4xl mx-auto space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Button variant="ghost" onClick={onBack} className="text-brand-muted hover:text-brand-ink w-fit px-0 sm:px-4">
          <ChevronLeft size={18} className="sm:size-5" /> <span className="text-[10px] sm:text-sm font-black tracking-widest uppercase">BACK TO FIXTURES</span>
        </Button>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {isOrganizer && (
            <>
              {currentInnings === 1 && (
                <Button 
                  onClick={switchInnings} 
                  disabled={loading} 
                  className="bg-brand-accent text-brand-bg hover:bg-white font-black tracking-widest text-[8px] sm:text-[10px] px-4 sm:px-6 py-2 sm:py-3 shadow-[0_0_20px_rgba(16,185,129,0.3)]"
                >
                  START 2ND INNINGS
                </Button>
              )}
              <Button 
                onClick={deleteMatch} 
                disabled={loading} 
                variant="ghost" 
                className="text-red-500 hover:bg-red-500/10 font-black tracking-widest text-[8px] sm:text-[10px] px-3 sm:px-4"
              >
                <Trash2 size={14} className="sm:size-4 mr-1.5 sm:mr-2" /> DELETE
              </Button>
            </>
          )}
          <Button onClick={completeMatch} disabled={loading} className="brutal-button bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg text-[8px] sm:text-sm px-4 sm:px-6 py-2 sm:py-3">
            <Trophy size={14} className="sm:size-[18px] mr-1.5 sm:mr-2" /> COMPLETE
          </Button>
        </div>
      </div>

      {isOrganizer && (
        <div className="glass-card p-5 sm:p-8">
          <div className="flex items-center gap-2 sm:gap-3 mb-5 sm:mb-6">
            <div className="p-1.5 sm:p-2 bg-brand-accent/10 rounded-lg text-brand-accent">
              <Settings size={20} className="sm:size-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-display font-bold uppercase tracking-tight">MATCH CONFIGURATION</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            <div className="space-y-1.5 sm:space-y-2">
              <label className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">VENUE</label>
              <input 
                value={venue} 
                onChange={(e) => setVenue(e.target.value)}
                className="w-full bg-brand-bg/50 border border-brand-border rounded-xl px-4 py-2.5 sm:py-3 text-xs sm:text-sm focus:border-brand-accent outline-none transition-colors"
                placeholder="Stadium Name"
              />
            </div>
            <div className="space-y-1.5 sm:space-y-2">
              <label className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">TOSS WINNER</label>
              <select 
                value={tossWinner} 
                onChange={(e) => setTossWinner(e.target.value)}
                className="w-full bg-brand-bg/50 border border-brand-border rounded-xl px-4 py-2.5 sm:py-3 text-xs sm:text-sm focus:border-brand-accent outline-none transition-colors appearance-none"
              >
                <option value="">Select Team</option>
                <option value={match.team1Id}>{teams.find(t => t.id === match.team1Id)?.name || 'Team 1'}</option>
                <option value={match.team2Id}>{teams.find(t => t.id === match.team2Id)?.name || 'Team 2'}</option>
              </select>
            </div>
            <div className="space-y-1.5 sm:space-y-2">
              <label className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">TOSS DECISION</label>
              <select 
                value={tossDecision} 
                onChange={(e) => setTossDecision(e.target.value as any)}
                className="w-full bg-brand-bg/50 border border-brand-border rounded-xl px-4 py-2.5 sm:py-3 text-xs sm:text-sm focus:border-brand-accent outline-none transition-colors appearance-none"
              >
                <option value="">Select Decision</option>
                <option value="bat">Bat</option>
                <option value="bowl">Bowl</option>
              </select>
            </div>
            <div className="space-y-1.5 sm:space-y-2">
              <label className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">MATCH OVERS</label>
              <input 
                type="number"
                value={matchOvers} 
                onChange={(e) => setMatchOvers(Number(e.target.value))}
                className="w-full bg-brand-bg/50 border border-brand-border rounded-xl px-4 py-2.5 sm:py-3 text-xs sm:text-sm focus:border-brand-accent outline-none transition-colors"
                placeholder="Overs"
              />
            </div>
          </div>
          <div className="mt-6 sm:mt-8 space-y-4">
            <label className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">MATCH HIGHLIGHTS</label>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
              <div className="space-y-1.5 sm:space-y-2">
                <label className="text-[8px] font-mono font-bold text-brand-muted/60 uppercase tracking-widest ml-2">EXTERNAL VIDEO LINK (YOUTUBE/VIMEO)</label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input 
                    value={highlightsUrl} 
                    onChange={(e) => setHighlightsUrl(e.target.value)}
                    className="flex-1 bg-brand-bg/50 border border-brand-border rounded-xl px-4 py-2.5 sm:py-3 text-xs sm:text-sm focus:border-brand-accent outline-none transition-colors"
                    placeholder="https://www.youtube.com/watch?v=..."
                  />
                  <Button onClick={saveMatchInfo} disabled={loading} className="brutal-button px-6 py-2.5 sm:py-3 text-[10px] sm:text-xs">
                    SAVE LINK
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5 sm:space-y-2">
                <label className="text-[8px] font-mono font-bold text-brand-muted/60 uppercase tracking-widest ml-2">DIRECT VIDEO UPLOAD</label>
                <div className="relative">
                  <input 
                    type="file" 
                    accept="video/*"
                    onChange={handleVideoUpload}
                    disabled={isUploadingVideo}
                    className="hidden"
                    id="video-upload"
                  />
                  <label 
                    htmlFor="video-upload"
                    className={cn(
                      "w-full flex items-center justify-center gap-2 sm:gap-3 bg-brand-bg/50 border border-dashed border-brand-border rounded-xl px-4 py-2.5 sm:py-3 text-xs sm:text-sm cursor-pointer hover:border-brand-accent transition-all",
                      isUploadingVideo && "opacity-50 cursor-not-allowed"
                    )}
                  >
                    {isUploadingVideo ? (
                      <>
                        <Loader2 className="animate-spin text-brand-accent" size={16} />
                        <span className="font-bold text-brand-accent">UPLOADING...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="text-brand-muted" size={16} />
                        <span className="font-bold text-brand-muted">CHOOSE VIDEO FILE</span>
                      </>
                    )}
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {currentInnings === 2 && match.score1 && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="bg-brand-accent/10 border border-brand-accent/20 rounded-2xl sm:rounded-3xl p-4 sm:p-8 text-center relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 sm:p-8 opacity-5 pointer-events-none group-hover:scale-110 transition-transform duration-500">
            <Trophy size={40} className="sm:size-20 text-brand-accent" />
          </div>
          <div className="relative z-10">
            <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-accent uppercase tracking-[0.3em] mb-2 sm:mb-4">TARGET TO WIN</div>
            <div className="flex flex-col items-center gap-1 sm:gap-2">
              <div className="text-4xl sm:text-6xl font-display font-black text-brand-accent tracking-tighter">
                {match.score1.runs + 1}
              </div>
              <div className="text-[9px] sm:text-xs font-mono font-bold text-brand-muted uppercase tracking-widest flex flex-wrap justify-center items-center gap-2 sm:gap-3 px-2">
                <span>NEED {Math.max(0, match.score1.runs + 1 - score.runs)} RUNS</span>
                <div className="hidden sm:block w-1 h-1 bg-brand-muted/20 rounded-full" />
                <span>FROM {Math.max(0, (Number(match.overs || tournament.overs) * 6) - (score.overs * 6 + score.balls))} BALLS</span>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      <div className="glass-card p-5 sm:p-10 relative overflow-hidden">
        <div className="absolute top-0 right-0 p-2 sm:p-4">
          <Badge variant="destructive" className="animate-pulse font-black tracking-widest text-[7px] sm:text-xs">LIVE SCORING</Badge>
        </div>
        <div className="flex flex-col items-center text-center space-y-4 sm:space-y-6">
          <div className="text-brand-accent font-mono font-bold tracking-[0.2em] text-[10px] sm:text-sm uppercase px-4">
            {teams.find(t => t.id === battingTeamId)?.name} INNINGS ({currentInnings})
          </div>
          <div className="flex items-baseline gap-1.5 sm:gap-4">
            <span className="text-4xl sm:text-8xl font-display font-black tracking-tighter leading-none">{score.runs}</span>
            <span className="text-xl sm:text-5xl font-display font-bold text-brand-muted">/</span>
            <span className="text-2xl sm:text-6xl font-display font-bold text-brand-accent">{score.wickets}</span>
          </div>
          <div className="flex items-center gap-4 sm:gap-6">
            <div className="flex flex-col">
              <span className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">OVERS</span>
              <span className="text-base sm:text-2xl font-display font-bold">{score.overs}.{score.balls}</span>
            </div>
            <div className="w-px h-6 sm:h-10 bg-brand-border" />
            <div className="flex flex-col">
              <span className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">RUN RATE</span>
              <span className="text-base sm:text-2xl font-display font-bold">
                {((score.runs / (score.overs * 6 + score.balls)) * 6 || 0).toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
        <div className="md:col-span-2 space-y-4 sm:space-y-6">
          {isOrganizer && (
            <div className="glass-card p-5 sm:p-8">
              <h4 className="text-[10px] sm:text-xs font-mono font-bold text-brand-muted uppercase tracking-[0.2em] mb-4 sm:mb-6">RUNS</h4>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 sm:gap-4">
                {[0, 1, 2, 3, 4, 6].map(run => (
                  <button
                    key={run}
                    onClick={() => updateScore(run)}
                    disabled={loading}
                    className="h-14 sm:h-20 rounded-xl sm:rounded-2xl bg-brand-ink/5 border border-brand-border flex items-center justify-center text-xl sm:text-3xl font-display font-black hover:bg-brand-accent hover:text-brand-bg hover:border-brand-accent transition-all active:scale-95 disabled:opacity-50"
                  >
                    {run}
                  </button>
                ))}
                <button
                  onClick={() => updateScore(0, true)}
                  disabled={loading}
                  className="h-14 sm:h-20 rounded-xl sm:rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-base sm:text-xl font-display font-black text-red-500 hover:bg-red-500 hover:text-white transition-all active:scale-95 disabled:opacity-50"
                >
                  WKT
                </button>
                <button
                  onClick={() => updateScore(1, false, true)}
                  disabled={loading}
                  className="h-14 sm:h-20 rounded-xl sm:rounded-2xl bg-brand-accent/10 border border-brand-accent/20 flex items-center justify-center text-base sm:text-xl font-display font-black text-brand-accent hover:bg-brand-accent hover:text-brand-bg transition-all active:scale-95 disabled:opacity-50"
                >
                  EXT
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-6">
          {isOrganizer && (
            <div className="glass-card p-5 sm:p-8">
              <h4 className="text-[10px] sm:text-xs font-mono font-bold text-brand-muted uppercase tracking-[0.2em] mb-5 sm:mb-6">ACTIVE PLAYERS</h4>
              <div className="space-y-5 sm:space-y-6">
                <div className="space-y-1.5 sm:space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">STRIKER</label>
                    <button 
                      onClick={() => {
                        const temp = selectedBatsman;
                        setSelectedBatsman(nonStriker);
                        setNonStriker(temp);
                      }}
                      className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-accent hover:text-white transition-colors uppercase tracking-widest flex items-center gap-1"
                    >
                      <Activity size={10} /> SWAP STRIKE
                    </button>
                  </div>
                  <select 
                    value={selectedBatsman} 
                    onChange={async (e) => {
                      const val = e.target.value;
                      setSelectedBatsman(val);
                      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
                      await updateDoc(matchRef, { strikerId: val });
                    }}
                    className="w-full bg-brand-bg/50 border border-brand-border rounded-xl px-4 py-2.5 sm:py-3 text-xs sm:text-sm focus:border-brand-accent outline-none appearance-none"
                  >
                    <option value="">Select Striker</option>
                    {players.filter(p => p.teamId === battingTeamId).map(p => (
                      <option key={p.id} value={p.id} disabled={p.id === nonStriker}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5 sm:space-y-2">
                  <label className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">NON-STRIKER</label>
                  <select 
                    value={nonStriker} 
                    onChange={async (e) => {
                      const val = e.target.value;
                      setNonStriker(val);
                      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
                      await updateDoc(matchRef, { nonStrikerId: val });
                    }}
                    className="w-full bg-brand-bg/50 border border-brand-border rounded-xl px-4 py-2.5 sm:py-3 text-xs sm:text-sm focus:border-brand-accent outline-none appearance-none"
                  >
                    <option value="">Select Non-Striker</option>
                    {players.filter(p => p.teamId === battingTeamId).map(p => (
                      <option key={p.id} value={p.id} disabled={p.id === selectedBatsman}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5 sm:space-y-2">
                  <label className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">BOWLER</label>
                  <select 
                    value={selectedBowler} 
                    onChange={async (e) => {
                      const val = e.target.value;
                      setSelectedBowler(val);
                      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
                      await updateDoc(matchRef, { currentBowlerId: val });
                    }}
                    className="w-full bg-brand-bg/50 border border-brand-border rounded-xl px-4 py-2.5 sm:py-3 text-xs sm:text-sm focus:border-brand-accent outline-none appearance-none"
                  >
                    <option value="">Select Bowler</option>
                    {players.filter(p => p.teamId === bowlingTeamId).map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New Batsman Modal */}
      {showBatsmanModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-brand-bg/80 backdrop-blur-xl">
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="glass-card p-10 w-full max-w-md border-brand-accent/20">
            <h3 className="text-2xl font-display font-black uppercase tracking-tight mb-6 flex items-center gap-3">
              <UserPlus className="text-brand-accent" /> CHOOSE NEXT BATSMAN
            </h3>
            <div className="space-y-4">
              {players.filter(p => p.teamId === battingTeamId && p.id !== nonStriker).map(p => (
                <button
                  key={p.id}
                  onClick={async () => {
                    setSelectedBatsman(p.id);
                    const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
                    await updateDoc(matchRef, { strikerId: p.id });
                    setShowBatsmanModal(false);
                  }}
                  className="w-full p-4 bg-brand-ink/5 border border-brand-border rounded-2xl text-left font-bold hover:bg-brand-accent hover:text-brand-bg transition-all flex items-center justify-between group"
                >
                  <span>{p.name}</span>
                  <ChevronRight size={16} className="opacity-0 group-hover:opacity-100 transition-all" />
                </button>
              ))}
            </div>
          </motion.div>
        </div>
      )}

      {/* New Bowler Modal */}
      {showBowlerModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-brand-bg/80 backdrop-blur-xl">
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="glass-card p-10 w-full max-w-md border-brand-accent/20">
            <h3 className="text-2xl font-display font-black uppercase tracking-tight mb-6 flex items-center gap-3">
              <Activity className="text-brand-accent" /> CHOOSE NEXT BOWLER
            </h3>
            <div className="space-y-4">
              {players.filter(p => p.teamId === bowlingTeamId && p.id !== selectedBowler).map(p => (
                <button
                  key={p.id}
                  onClick={async () => {
                    setSelectedBowler(p.id);
                    const matchRef = doc(db, 'tournaments', tournament.id, 'matches', match.id);
                    await updateDoc(matchRef, { currentBowlerId: p.id });
                    setShowBowlerModal(false);
                  }}
                  className="w-full p-4 bg-brand-ink/5 border border-brand-border rounded-2xl text-left font-bold hover:bg-brand-accent hover:text-brand-bg transition-all flex items-center justify-between group"
                >
                  <span>{p.name}</span>
                  <ChevronRight size={16} className="opacity-0 group-hover:opacity-100 transition-all" />
                </button>
              ))}
            </div>
          </motion.div>
        </div>
      )}

      {/* Innings Done Modal */}
      {showInningsDoneModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-brand-bg/80 backdrop-blur-xl">
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="glass-card p-10 w-full max-w-md text-center border-brand-accent/20">
            <div className="w-20 h-20 bg-brand-accent/10 rounded-3xl flex items-center justify-center mx-auto mb-6 border border-brand-accent/20">
              <Trophy className="text-brand-accent" size={40} />
            </div>
            <h2 className="text-3xl font-display font-black uppercase tracking-tight mb-4">INNINGS COMPLETED!</h2>
            <div className="text-5xl font-display font-black text-brand-accent mb-8">
              {score.runs} / {score.wickets}
              <div className="text-xs font-mono text-brand-muted mt-2 uppercase tracking-widest">
                IN {score.overs}.{score.balls} OVERS
              </div>
            </div>
            <div className="space-y-4">
              {currentInnings === 1 ? (
                <Button onClick={() => { setShowInningsDoneModal(false); switchInnings(); }} className="w-full brutal-button py-4">
                  START 2ND INNINGS
                </Button>
              ) : (
                <Button onClick={() => { setShowInningsDoneModal(false); completeMatch(); }} className="w-full brutal-button py-4">
                  COMPLETE MATCH
                </Button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}

function TournamentDetail({ tournament, onBack, user, userProfile, allAdmins }: { tournament: Tournament; onBack: () => void; user: User | null; userProfile: UserProfile | null, allAdmins: UserProfile[] }) {
  const [editFormat, setEditFormat] = React.useState('20');
  const [editCustomOvers, setEditCustomOvers] = React.useState('');
  const [editType, setEditType] = React.useState<'league' | 'group-wise'>('league');
  const [editGroups, setEditGroups] = React.useState('');

  React.useEffect(() => {
    if (tournament) {
      const standardFormats = ['20', '50', '10', '5', '90', '6', '8'];
      const currentOvers = String(tournament.overs);
      if (standardFormats.includes(currentOvers)) {
        setEditFormat(currentOvers);
        setEditCustomOvers('');
      } else {
        setEditFormat('custom');
        setEditCustomOvers(currentOvers);
      }
      setEditType(tournament.type || 'league');
      setEditGroups(tournament.groups?.join(', ') || '');
    }
  }, [tournament]);
  const [activeTab, setActiveTab] = React.useState<'live' | 'matches' | 'teams' | 'table' | 'stats' | 'match-center' | 'settings'>('live');
  const [matches, setMatches] = React.useState<Match[]>([]);
  const [teams, setTeams] = React.useState<Team[]>([]);
  const [players, setPlayers] = React.useState<Player[]>([]);
  const [selectedMatchId, setSelectedMatchId] = React.useState<string | null>(null);
  const [viewingMatchId, setViewingMatchId] = React.useState<string | null>(null);

  // Deep Linking for TournamentDetail
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    const mId = params.get('matchId');
    if (tab) setActiveTab(tab as any);
    if (mId) setViewingMatchId(mId);
  }, []);

  React.useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', activeTab);
    if (viewingMatchId) {
      url.searchParams.set('matchId', viewingMatchId);
    } else {
      url.searchParams.delete('matchId');
    }
    window.history.pushState({}, '', url.toString());
  }, [activeTab, viewingMatchId]);
  const [showTeamModal, setShowTeamModal] = React.useState(false);
  const [showMatchModal, setShowMatchModal] = React.useState(false);
  const [editingMatchId, setEditingMatchId] = React.useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = React.useState(false);
  const [pendingMatchUpdate, setPendingMatchUpdate] = React.useState<{ venue: string, date: string } | null>(null);
  const [selectedPlayerIds, setSelectedPlayerIds] = React.useState<string[]>([]);
  const [showComparison, setShowComparison] = React.useState(false);
  const [playerSearchQuery, setPlayerSearchQuery] = React.useState('');
  const [playerTeamFilter, setPlayerTeamFilter] = React.useState('');
  const [playerRoleFilter, setPlayerRoleFilter] = React.useState('');
  const [sortConfig, setSortConfig] = React.useState<{ key: keyof Team; direction: 'asc' | 'desc' }>({
    key: 'points',
    direction: 'desc'
  });
  const [selectedSquadTeamId, setSelectedSquadTeamId] = React.useState<string | null>(null);
  const [viewingPlayerId, setViewingPlayerId] = React.useState<string | null>(null);
  const [editingBioPlayerId, setEditingBioPlayerId] = React.useState<string | null>(null);
  const [tempBio, setTempBio] = React.useState('');

  const handleSort = (key: keyof Team) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'desc' ? 'asc' : 'desc'
    }));
  };

  const getSortedTeams = (teamsToSort: Team[]) => {
    return [...teamsToSort].sort((a, b) => {
      const aValue = a[sortConfig.key];
      const bValue = b[sortConfig.key];

      if (aValue === undefined || bValue === undefined) return 0;

      if (aValue < bValue) {
        return sortConfig.direction === 'asc' ? -1 : 1;
      }
      if (aValue > bValue) {
        return sortConfig.direction === 'asc' ? 1 : -1;
      }
      
      // Secondary sort by NRR if primary sort is points
      if (sortConfig.key === 'points') {
        if (a.nrr < b.nrr) return sortConfig.direction === 'asc' ? -1 : 1;
        if (a.nrr > b.nrr) return sortConfig.direction === 'asc' ? 1 : -1;
      }

      return 0;
    });
  };

  const handleUpdateMatchDetails = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingMatchId) return;

    const formData = new FormData(e.currentTarget);
    const venue = formData.get('venue') as string;
    const date = formData.get('date') as string;

    setPendingMatchUpdate({ venue, date });
    setShowConfirmModal(true);
  };

  const confirmMatchUpdate = async () => {
    if (!editingMatchId || !pendingMatchUpdate) return;

    try {
      const matchRef = doc(db, 'tournaments', tournament.id, 'matches', editingMatchId);
      await updateDoc(matchRef, {
        venue: pendingMatchUpdate.venue,
        date: new Date(pendingMatchUpdate.date).toISOString()
      });
      setEditingMatchId(null);
      setPendingMatchUpdate(null);
      setShowConfirmModal(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tournaments/${tournament.id}/matches/${editingMatchId}`);
    }
  };
  const [showPlayerModal, setShowPlayerModal] = React.useState(false);
  const [isUpdating, setIsUpdating] = React.useState(false);
  const [isUploading, setIsUploading] = React.useState(false);
  const [isUploadingPlayer, setIsUploadingPlayer] = React.useState(false);
  const [uploadingPlayerId, setUploadingPlayerId] = React.useState<string | null>(null);
  const [statsSortBy, setStatsSortBy] = React.useState<'runs' | 'wickets' | 'avg' | 'sr' | 'runsConceded' | 'econ'>('runs');
  const [statsSortDirection, setStatsSortDirection] = React.useState<'asc' | 'desc'>('desc');

  const handleStatsSort = (key: 'runs' | 'wickets' | 'avg' | 'sr' | 'runsConceded' | 'econ') => {
    if (statsSortBy === key) {
      setStatsSortDirection(prev => prev === 'desc' ? 'asc' : 'desc');
    } else {
      setStatsSortBy(key);
      // Default to desc for everything except economy
      setStatsSortDirection(key === 'econ' ? 'asc' : 'desc');
    }
  };
  const [loading, setLoading] = React.useState(false);
  
  const isSuperAdmin = userProfile?.role === 'superadmin' || user?.email === 'youali5715@gmail.com';
  const isOrganizer = user && (
    (userProfile?.role === 'admin' && (tournament.organizerId === user.uid || tournament.coOrganizers?.includes(user.uid))) ||
    isSuperAdmin
  );

  React.useEffect(() => {
    const qMatches = query(collection(db, 'tournaments', tournament.id, 'matches'), orderBy('date', 'asc'));
    const qTeams = query(collection(db, 'tournaments', tournament.id, 'teams'), orderBy('points', 'desc'));
    const qPlayers = query(collection(db, 'tournaments', tournament.id, 'players'), orderBy('runs', 'desc'));

    const unsubMatches = onSnapshot(qMatches, (snap) => {
      setMatches(snap.docs.map(d => ({ id: d.id, ...d.data() } as Match)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `tournaments/${tournament.id}/matches`);
    });
    const unsubTeams = onSnapshot(qTeams, (snap) => {
      setTeams(snap.docs.map(d => ({ id: d.id, ...d.data() } as Team)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `tournaments/${tournament.id}/teams`);
    });
    const unsubPlayers = onSnapshot(qPlayers, (snap) => {
      setPlayers(snap.docs.map(d => ({ id: d.id, ...d.data() } as Player)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `tournaments/${tournament.id}/players`);
    });

    return () => { unsubMatches(); unsubTeams(); unsubPlayers(); };
  }, [tournament.id]);

  const deleteMatch = async (matchId: string) => {
    if (!confirm('Are you sure you want to delete this match and all its commentary?')) return;
    setLoading(true);
    try {
      // 1. Delete Commentary
      const commentarySnapshot = await getDocs(collection(db, 'tournaments', tournament.id, 'matches', matchId, 'commentary'));
      const deleteCommentaryPromises = commentarySnapshot.docs.map(c => deleteDoc(c.ref));
      await Promise.all(deleteCommentaryPromises);

      // 2. Delete Match
      await deleteDoc(doc(db, 'tournaments', tournament.id, 'matches', matchId));
      alert('Match deleted successfully!');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `tournaments/${tournament.id}/matches/${matchId}`);
    } finally {
      setLoading(false);
    }
  };

  const handleAddTeam = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const logoFile = formData.get('logoFile') as File;
    let logoUrl = formData.get('logoUrl') as string || '';

    setIsUploading(true);
    try {
      if (logoFile && logoFile.size > 0) {
        const storageRef = ref(storage, `teams/${tournament.id}/${Date.now()}_${logoFile.name}`);
        const snapshot = await uploadBytes(storageRef, logoFile);
        logoUrl = await getDownloadURL(snapshot.ref);
      }

      await addDoc(collection(db, 'tournaments', tournament.id, 'teams'), {
        name: formData.get('name'),
        logoUrl: logoUrl,
        tournamentId: tournament.id,
        group: formData.get('group') || '',
        played: Number(formData.get('played')) || 0,
        won: Number(formData.get('won')) || 0,
        lost: Number(formData.get('lost')) || 0,
        points: Number(formData.get('points')) || 0,
        nrr: Number(formData.get('nrr')) || 0,
        runsScored: 0,
        runsConceded: 0,
        ballsFaced: 0,
        ballsBowled: 0
      });
      setShowTeamModal(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `tournaments/${tournament.id}/teams`);
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveTeam = async (teamId: string) => {
    // Check if team is part of any matches
    const matchesQuery = query(
      collection(db, 'tournaments', tournament.id, 'matches'),
      where('team1Id', '==', teamId)
    );
    const matchesQuery2 = query(
      collection(db, 'tournaments', tournament.id, 'matches'),
      where('team2Id', '==', teamId)
    );
    
    try {
      const [snap1, snap2] = await Promise.all([getDocs(matchesQuery), getDocs(matchesQuery2)]);
      if (!snap1.empty || !snap2.empty) {
        alert('Cannot remove team because it is scheduled in one or more matches. Please delete the matches first.');
        return;
      }

      if (!window.confirm('Are you sure you want to remove this team? This will also remove all players associated with this team.')) return;
      
      // 1. Delete all players associated with this team
      const playersQuery = query(collection(db, 'tournaments', tournament.id, 'players'), where('teamId', '==', teamId));
      const playersSnapshot = await getDocs(playersQuery);
      const deletePlayersPromises = playersSnapshot.docs.map(playerDoc => deleteDoc(playerDoc.ref));
      await Promise.all(deletePlayersPromises);

      // 2. Delete the team document
      await deleteDoc(doc(db, 'tournaments', tournament.id, 'teams', teamId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `tournaments/${tournament.id}/teams/${teamId}`);
    }
  };

  const handleAddPlayer = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const photoFile = formData.get('photoFile') as File;
    let photoUrl = '';

    setIsUploadingPlayer(true);
    try {
      if (photoFile && photoFile.size > 0) {
        const storageRef = ref(storage, `players/${tournament.id}/${Date.now()}_${photoFile.name}`);
        const snapshot = await uploadBytes(storageRef, photoFile);
        photoUrl = await getDownloadURL(snapshot.ref);
      }

      await addDoc(collection(db, 'tournaments', tournament.id, 'players'), {
        name: formData.get('name'),
        teamId: formData.get('teamId'),
        tournamentId: tournament.id,
        role: formData.get('role'),
        bio: formData.get('bio') || '',
        runs: 0,
        wickets: 0,
        photoUrl,
        inningsPlayed: 0,
        ballsFaced: 0,
        runsConceded: 0,
        ballsBowled: 0
      });
      setShowPlayerModal(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `tournaments/${tournament.id}/players`);
    } finally {
      setIsUploadingPlayer(false);
    }
  };

  const handleUpdatePlayerPhoto = async (playerId: string, file: File) => {
    if (!file) return;
    setUploadingPlayerId(playerId);
    try {
      const storageRef = ref(storage, `players/${tournament.id}/${Date.now()}_${file.name}`);
      const snapshot = await uploadBytes(storageRef, file);
      const photoUrl = await getDownloadURL(snapshot.ref);
      
      const playerRef = doc(db, 'tournaments', tournament.id, 'players', playerId);
      await updateDoc(playerRef, { photoUrl });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tournaments/${tournament.id}/players/${playerId}`);
    } finally {
      setUploadingPlayerId(null);
    }
  };

  const handleUpdatePlayerBio = async (playerId: string, bio: string) => {
    try {
      const playerRef = doc(db, 'tournaments', tournament.id, 'players', playerId);
      await updateDoc(playerRef, { bio });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tournaments/${tournament.id}/players/${playerId}`);
    }
  };

  const handleScheduleMatch = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    try {
      await addDoc(collection(db, 'tournaments', tournament.id, 'matches'), {
        team1Id: formData.get('team1'),
        team2Id: formData.get('team2'),
        date: formData.get('date'),
        venue: formData.get('venue') || '',
        overs: Number(formData.get('overs')) || tournament.overs,
        tournamentId: tournament.id,
        status: 'scheduled',
        score1: { runs: 0, wickets: 0, overs: 0, balls: 0 },
        score2: { runs: 0, wickets: 0, overs: 0, balls: 0 }
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `tournaments/${tournament.id}/matches`);
    }
    setShowMatchModal(false);
  };

  const handleGenerateFinal = async () => {
    if (tournament.type !== 'group-wise') return;
    
    // Check if final already exists
    const existingFinal = matches.find(m => m.isFinal);
    if (existingFinal) {
      alert('Final match has already been generated.');
      return;
    }

    const groupToppers: Team[] = [];
    const groups = tournament.groups || [];
    
    for (const groupName of groups) {
      const groupTeams = teams.filter(t => t.group === groupName);
      const sortedGroupTeams = getSortedTeams(groupTeams);
      if (sortedGroupTeams.length > 0) {
        groupToppers.push(sortedGroupTeams[0]);
      }
    }

    if (groupToppers.length < 2) {
      alert('Need at least 2 groups with teams to generate a final.');
      return;
    }

    // If more than 2 groups, we take the top 2 overall toppers based on points/NRR
    let finalists = groupToppers;
    if (groupToppers.length > 2) {
      finalists = getSortedTeams(groupToppers).slice(0, 2);
    }

    try {
      await addDoc(collection(db, 'tournaments', tournament.id, 'matches'), {
        team1Id: finalists[0].id,
        team2Id: finalists[1].id,
        date: new Date().toISOString().split('T')[0],
        venue: 'Tournament Final',
        overs: tournament.overs,
        tournamentId: tournament.id,
        status: 'scheduled',
        isFinal: true,
        score1: { runs: 0, wickets: 0, overs: 0, balls: 0 },
        score2: { runs: 0, wickets: 0, overs: 0, balls: 0 }
      });
      alert(`Final match generated: ${finalists[0].name} vs ${finalists[1].name}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `tournaments/${tournament.id}/matches`);
    }
  };

  const handleUpdateTournament = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsUpdating(true);
    const formData = new FormData(e.currentTarget);
    const overs = editFormat === 'custom' ? Number(editCustomOvers) : Number(editFormat);
    const groups = editType === 'group-wise' ? editGroups.split(',').map(g => g.trim()).filter(g => g) : [];
    try {
      const tournamentRef = doc(db, 'tournaments', tournament.id);
      await updateDoc(tournamentRef, {
        name: formData.get('name') as string,
        location: formData.get('location') as string,
        startDate: formData.get('startDate') as string,
        endDate: formData.get('endDate') as string,
        overs: overs,
        type: editType,
        groups: groups,
        organizerId: (isSuperAdmin ? formData.get('organizerId') : tournament.organizerId) as string,
        coOrganizers: isSuperAdmin ? (formData.getAll('coOrganizers') as string[]) : (tournament.coOrganizers || []),
      });
      alert('Tournament updated successfully!');
    } catch (error) {
      console.error('Update failed', error);
    } finally {
      setIsUpdating(false);
    }
  };

  const [showDeleteModal, setShowDeleteModal] = React.useState(false);

  const deleteTournament = async () => {
    setLoading(true);
    try {
      // 1. Delete Matches and their Commentary
      const matchesSnapshot = await getDocs(collection(db, 'tournaments', tournament.id, 'matches'));
      for (const matchDoc of matchesSnapshot.docs) {
        const commentarySnapshot = await getDocs(collection(db, 'tournaments', tournament.id, 'matches', matchDoc.id, 'commentary'));
        const deleteCommentaryPromises = commentarySnapshot.docs.map(c => deleteDoc(c.ref));
        await Promise.all(deleteCommentaryPromises);
        await deleteDoc(matchDoc.ref);
      }

      // 2. Delete Teams
      const teamsSnapshot = await getDocs(collection(db, 'tournaments', tournament.id, 'teams'));
      const deleteTeamsPromises = teamsSnapshot.docs.map(t => deleteDoc(t.ref));
      await Promise.all(deleteTeamsPromises);

      // 3. Delete Players
      const playersSnapshot = await getDocs(collection(db, 'tournaments', tournament.id, 'players'));
      const deletePlayersPromises = playersSnapshot.docs.map(p => deleteDoc(p.ref));
      await Promise.all(deletePlayersPromises);

      // 4. Finally delete the tournament itself
      await deleteDoc(doc(db, 'tournaments', tournament.id));
      alert('Tournament and all associated data deleted successfully!');
      onBack();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `tournaments/${tournament.id}`);
    } finally {
      setLoading(false);
      setShowDeleteModal(false);
    }
  };

  const viewingMatch = matches.find(m => m.id === viewingMatchId);
  const selectedMatch = matches.find(m => m.id === selectedMatchId);

  if (viewingMatch) {
    return (
      <MatchDetails 
        match={viewingMatch} 
        tournament={tournament} 
        teams={teams} 
        onBack={() => setViewingMatchId(null)} 
        onScore={() => { setSelectedMatchId(viewingMatchId); setViewingMatchId(null); }}
        isOrganizer={isOrganizer} 
      />
    );
  }

  if (selectedMatch) {
    return <MatchScorer match={selectedMatch} tournament={tournament} onBack={() => setSelectedMatchId(null)} isOrganizer={isOrganizer} />;
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
      {/* Tournament Hero */}
      <div className="glass-card overflow-hidden">
        <div className="h-28 sm:h-48 bg-gradient-to-r from-brand-accent/20 to-brand-bg relative">
          <div className="absolute inset-0 bg-[url('https://picsum.photos/seed/cricket/1200/400')] bg-cover bg-center opacity-20 mix-blend-overlay" />
          <div className="absolute top-3 sm:top-6 left-3 sm:left-6 flex items-center gap-2 flex-wrap">
            <Button variant="ghost" onClick={onBack} className="text-brand-ink hover:bg-brand-ink/10 h-7 sm:h-10 px-2 sm:px-4 text-[8px] sm:text-xs font-bold tracking-widest">
              <ChevronLeft size={14} className="sm:size-5" /> BACK
            </Button>
            <Button 
              variant="ghost" 
              onClick={() => {
                navigator.clipboard.writeText(window.location.href);
                alert('Tournament link copied!');
              }} 
              className="text-brand-accent hover:bg-brand-accent/10 flex items-center gap-1.5 sm:gap-2 h-7 sm:h-10 px-2 sm:px-4 text-[8px] sm:text-xs font-bold tracking-widest"
            >
              <Sparkles size={12} className="sm:size-[18px]" /> SHARE
            </Button>
            {isSuperAdmin && (
              <Button 
                variant="ghost" 
                onClick={() => setShowDeleteModal(true)}
                disabled={loading}
                className="text-red-500 hover:bg-red-500/10 flex items-center gap-1.5 sm:gap-2 h-7 sm:h-10 px-2 sm:px-4 text-[8px] sm:text-xs font-bold tracking-widest"
              >
                <Trash2 size={12} className="sm:size-[18px]" /> DELETE
              </Button>
            )}
          </div>
        </div>
        <div className="px-4 sm:px-8 pb-5 sm:pb-8 -mt-6 sm:-mt-12 relative z-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 sm:gap-6">
            <div className="flex items-end gap-3 sm:gap-6">
              <div className="w-16 h-16 sm:w-32 sm:h-32 bg-brand-bg rounded-xl sm:rounded-3xl border-2 sm:border-4 border-brand-accent flex items-center justify-center text-brand-accent shadow-2xl flex-shrink-0">
                <Trophy size={32} className="sm:size-16" />
              </div>
              <div className="pb-0.5 sm:pb-2 min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-3 mb-1 sm:mb-2">
                  <Badge variant={tournament.status === 'ongoing' ? 'success' : 'default'} className="uppercase tracking-widest font-black text-[7px] sm:text-[10px] px-1 sm:px-2.5">{tournament.status}</Badge>
                  <span className="text-[7px] sm:text-xs font-mono font-bold text-brand-accent uppercase tracking-widest">{tournament.overs} OVERS FORMAT</span>
                </div>
                <h1 className="text-lg sm:text-4xl font-display font-bold tracking-tight leading-none truncate">{tournament.name}</h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 sm:mt-4 text-brand-muted font-medium text-[9px] sm:text-sm">
                  <div className="flex items-center gap-1 sm:gap-2"><MapPin size={10} className="sm:size-4 text-brand-accent" /> {tournament.location}</div>
                  <div className="flex items-center gap-1 sm:gap-2"><Calendar size={10} className="sm:size-4 text-brand-accent" /> {format(new Date(tournament.startDate), 'MMM d')} - {format(new Date(tournament.endDate), 'MMM d, yyyy')}</div>
                </div>
              </div>
            </div>
            {isOrganizer && (
              <div className="flex gap-2 sm:gap-3 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                <Button onClick={() => setShowPlayerModal(true)} className="brutal-button flex items-center gap-1.5 sm:gap-2 bg-white text-brand-bg hover:bg-brand-accent hover:text-brand-bg text-[8px] sm:text-xs px-2.5 sm:px-5 h-8 sm:h-11 flex-shrink-0">
                  <UserPlus size={14} className="sm:size-[18px]" strokeWidth={3} /> PLAYER
                </Button>
                <Button onClick={() => setShowTeamModal(true)} className="brutal-button flex items-center gap-1.5 sm:gap-2 text-[8px] sm:text-xs px-2.5 sm:px-5 h-8 sm:h-11 flex-shrink-0">
                  <Plus size={14} className="sm:size-[18px]" strokeWidth={3} /> TEAM
                </Button>
                <Button onClick={() => setShowMatchModal(true)} className="brutal-button flex items-center gap-1.5 sm:gap-2 text-[8px] sm:text-xs px-2.5 sm:px-5 h-8 sm:h-11 flex-shrink-0">
                  <Plus size={14} className="sm:size-[18px]" strokeWidth={3} /> MATCH
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 sm:gap-2 bg-brand-surface/30 p-1 sm:p-1.5 rounded-xl sm:rounded-2xl border border-brand-border overflow-x-auto no-scrollbar w-full">
        {[
          { id: 'live', label: 'LIVE', icon: <Activity size={14} className="sm:size-4" /> },
          { id: 'matches', label: 'FIXTURES', icon: <Calendar size={14} className="sm:size-4" /> },
          { id: 'teams', label: 'TEAMS', icon: <Users size={14} className="sm:size-4" /> },
          { id: 'table', label: 'STANDINGS', icon: <List size={14} className="sm:size-4" /> },
          { id: 'stats', label: 'STATS', icon: <BarChart3 size={14} className="sm:size-4" /> },
          { id: 'match-center', label: 'CENTER', icon: <Layout size={14} className="sm:size-4" /> },
          ...(isOrganizer ? [{ id: 'settings', label: 'SETTINGS', icon: <Settings size={14} className="sm:size-4" /> }] : [])
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={cn(
              "flex items-center gap-1.5 sm:gap-2 px-3 sm:px-6 py-2 sm:py-3 rounded-lg sm:rounded-xl text-[8px] sm:text-xs font-bold tracking-widest transition-all whitespace-nowrap",
              activeTab === tab.id 
                ? "bg-brand-accent text-brand-bg shadow-[0_0_15px_rgba(16,185,129,0.2)]" 
                : "text-brand-muted hover:text-brand-ink hover:bg-brand-ink/5"
            )}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      <div className="min-h-[400px]">
        {activeTab === 'live' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {matches.filter(m => m.status === 'live').length > 0 ? (
              matches.filter(m => m.status === 'live').map(match => (
                <LiveMatchCard 
                  key={match.id} 
                  match={match} 
                  tournament={tournament} 
                  teams={teams} 
                  onClick={() => { setViewingMatchId(match.id); setActiveTab('match-center'); }} 
                />
              ))
            ) : (
              <div className="col-span-full glass-card p-12 flex flex-col items-center justify-center text-center">
                <div className="w-16 h-16 bg-brand-ink/5 rounded-full flex items-center justify-center text-brand-muted mb-4">
                  <Activity size={32} />
                </div>
                <h3 className="text-xl font-display font-bold mb-2">NO LIVE ACTION</h3>
                <p className="text-brand-muted">Check back later for ongoing matches</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'matches' && (
          <div className="grid grid-cols-1 gap-4 sm:gap-6">
            {isOrganizer && tournament.type === 'group-wise' && !matches.some(m => m.isFinal) && (
              <div className="col-span-full glass-card p-6 sm:p-10 flex flex-col sm:flex-row items-center justify-between gap-6 sm:gap-10 border-brand-accent/30 bg-brand-accent/5">
                <div className="flex-1 text-center sm:text-left">
                  <h3 className="text-lg sm:text-2xl font-display font-black mb-2 sm:mb-3 uppercase tracking-tight text-brand-accent">GENERATE FINAL MATCH</h3>
                  <p className="text-[10px] sm:text-sm text-brand-muted font-medium max-w-xl">Automatically schedule a final match between the top teams from each group. Ensure all group stage matches are completed for accurate standings.</p>
                </div>
                <Button onClick={handleGenerateFinal} className="brutal-button w-full sm:w-auto flex items-center justify-center gap-2 sm:gap-3 px-6 sm:px-10 h-12 sm:h-16 text-xs sm:text-lg font-black bg-brand-accent text-brand-bg hover:shadow-[0_0_30px_rgba(16,185,129,0.3)]">
                  <Trophy size={20} className="sm:size-6" /> GENERATE FINAL
                </Button>
              </div>
            )}
            {matches.length === 0 ? (
              <div className="col-span-full glass-card p-8 sm:p-12 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 sm:w-16 sm:h-16 bg-brand-ink/5 rounded-full flex items-center justify-center text-brand-muted mb-3 sm:mb-4">
                  <Calendar size={24} className="sm:size-8" />
                </div>
                <h3 className="text-lg sm:text-xl font-display font-bold mb-1 sm:mb-2 uppercase tracking-tight">NO FIXTURES YET</h3>
                <p className="text-[10px] sm:text-sm text-brand-muted font-medium">Matches will appear here once scheduled</p>
              </div>
            ) : (
              matches.map((m) => (
                <div 
                  key={m.id} 
                  className="glass-card p-4 sm:p-8 cursor-pointer hover:border-brand-accent/50 transition-all group relative overflow-hidden"
                  onClick={() => setViewingMatchId(m.id)}
                >
                  <div className="flex flex-col md:flex-row items-center justify-between gap-5 sm:gap-10">
                    <div className="flex-1 flex items-center justify-center md:justify-end gap-3 sm:gap-6 text-center md:text-right w-full">
                      <div className="space-y-0.5 sm:space-y-2 flex-1 md:flex-none">
                        <div className="text-sm sm:text-xl font-display font-black group-hover:text-brand-accent transition-colors truncate max-w-[140px] sm:max-w-none">{teams.find(t => t.id === m.team1Id)?.name || 'Team 1'}</div>
                        <div className="text-lg sm:text-3xl font-display font-black text-brand-muted">{m.score1?.runs || 0} <span className="opacity-20">/</span> {m.score1?.wickets || 0}</div>
                      </div>
                      <div className="w-10 h-10 sm:w-16 sm:h-16 rounded-lg sm:rounded-2xl bg-brand-bg flex items-center justify-center overflow-hidden border border-brand-border shadow-xl flex-shrink-0">
                        {teams.find(t => t.id === m.team1Id)?.logoUrl ? (
                          <img src={teams.find(t => t.id === m.team1Id)?.logoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <Users size={18} className="sm:size-6 text-brand-muted" />
                        )}
                      </div>
                    </div>
                    
                    <div className="flex flex-row md:flex-col items-center gap-3 sm:gap-4 px-2 sm:px-10">
                      {m.isFinal && (
                        <Badge variant="destructive" className="bg-brand-accent text-brand-bg border-none uppercase tracking-widest font-black text-[7px] sm:text-[10px] px-1 sm:px-2.5 animate-pulse">FINAL</Badge>
                      )}
                      <Badge variant={m.status === 'live' ? 'warning' : 'default'} className="uppercase tracking-widest font-black text-[7px] sm:text-[10px] px-1 sm:px-2.5">{m.status}</Badge>
                      <div className="flex flex-col items-center text-center">
                        <span className="text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">{format(new Date(m.date), 'MMM d')}</span>
                        <span className="text-[9px] sm:text-xs font-bold text-brand-ink">{format(new Date(m.date), 'h:mm a')}</span>
                      </div>
                      <div className="text-brand-accent font-display font-black text-lg sm:text-2xl italic opacity-20 tracking-tighter">VS</div>
                    </div>

                    <div className="flex-1 flex items-center justify-center md:justify-start gap-3 sm:gap-6 text-center md:text-left w-full">
                      <div className="w-10 h-10 sm:w-16 sm:h-16 rounded-lg sm:rounded-2xl bg-brand-bg flex items-center justify-center overflow-hidden border border-brand-border shadow-xl flex-shrink-0">
                        {teams.find(t => t.id === m.team2Id)?.logoUrl ? (
                          <img src={teams.find(t => t.id === m.team2Id)?.logoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <Users size={18} className="sm:size-6 text-brand-muted" />
                        )}
                      </div>
                      <div className="space-y-0.5 sm:space-y-2 flex-1 md:flex-none">
                        <div className="text-sm sm:text-xl font-display font-black group-hover:text-brand-accent transition-colors truncate max-w-[140px] sm:max-w-none">{teams.find(t => t.id === m.team2Id)?.name || 'Team 2'}</div>
                        <div className="text-lg sm:text-3xl font-display font-black text-brand-muted">{m.score2?.runs || 0} <span className="opacity-20">/</span> {m.score2?.wickets || 0}</div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 sm:mt-8 pt-3 sm:pt-6 border-t border-brand-border flex flex-col sm:flex-row justify-between items-center gap-3 sm:gap-4">
                    <div className="flex items-center gap-3 sm:gap-4 flex-wrap justify-center sm:justify-start">
                      {m.venue && (
                        <div className="flex items-center gap-1.5 sm:gap-2 text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">
                          <MapPin size={10} className="sm:size-3 text-brand-accent" /> {m.venue}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 sm:gap-2 text-[7px] sm:text-[10px] font-mono font-bold text-brand-accent uppercase tracking-widest">
                        <Trophy size={10} className="sm:size-3" /> {m.overs || tournament.overs} OVERS
                      </div>
                    </div>
                    <div className="flex items-center gap-3 sm:gap-4 w-full sm:w-auto justify-between sm:justify-end">
                      {isOrganizer && m.status !== 'completed' && (
                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <Button 
                            variant="ghost" 
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingMatchId(m.id);
                            }}
                            className="h-6 sm:h-8 px-2 sm:px-4 text-[7px] sm:text-[10px] font-black tracking-widest text-brand-accent hover:bg-brand-accent/10"
                          >
                            <Settings size={10} className="sm:size-3.5 mr-1 sm:mr-2" /> EDIT
                          </Button>
                          <Button 
                            variant="ghost" 
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteMatch(m.id);
                            }}
                            className="h-6 sm:h-8 px-2 sm:px-4 text-[7px] sm:text-[10px] font-black tracking-widest text-red-500 hover:bg-red-500/10"
                          >
                            <Trash2 size={10} className="sm:size-3.5 mr-1 sm:mr-2" /> DELETE
                          </Button>
                        </div>
                      )}
                      <div className="text-[7px] sm:text-[10px] font-black tracking-widest text-brand-muted group-hover:text-brand-accent transition-colors flex items-center gap-1 sm:gap-2">
                        MATCH CENTER <ChevronRight size={10} className="sm:size-3.5" />
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'teams' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-6">
            {teams.map((team) => (
              <div 
                key={team.id} 
                onClick={() => setSelectedSquadTeamId(team.id)}
                className="glass-card p-4 sm:p-8 flex flex-col items-center text-center group hover:border-brand-accent/30 transition-all cursor-pointer relative overflow-hidden"
              >
                <div className="absolute top-0 right-0 p-4 opacity-0 group-hover:opacity-10 transition-all">
                  <Eye size={40} className="text-brand-accent" />
                </div>
                <div className="w-16 h-16 sm:w-24 sm:h-24 bg-brand-bg rounded-xl sm:rounded-3xl mb-3 sm:mb-6 flex items-center justify-center text-brand-muted overflow-hidden border sm:border-2 border-brand-border group-hover:border-brand-accent/50 transition-all shadow-xl">
                  {team.logoUrl ? (
                    <img src={team.logoUrl} alt={team.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <Users size={24} className="sm:size-10" />
                  )}
                </div>
                <h3 className="font-display font-black text-xs sm:text-xl mb-1 sm:mb-2 tracking-tight truncate w-full">{team.name}</h3>
                <div className="flex items-center gap-1 sm:gap-2 text-[6px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-3">
                  <Activity size={8} className="sm:size-3 text-brand-accent" /> {team.played} PLAYED
                </div>
                <div className="text-[6px] sm:text-[8px] font-mono font-bold text-brand-accent uppercase tracking-[0.2em] opacity-0 group-hover:opacity-100 transition-all">
                  VIEW SQUAD
                </div>
                {isOrganizer && (
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveTeam(team.id);
                    }}
                    className="mt-2 sm:mt-4 text-[6px] sm:text-[10px] font-mono font-bold text-red-500 hover:text-red-400 transition-colors uppercase tracking-widest flex items-center gap-0.5 sm:gap-1"
                  >
                    <X size={8} className="sm:size-3" /> REMOVE
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {activeTab === 'table' && (
          <div className="space-y-8 sm:space-y-12">
            {tournament.type === 'group-wise' ? (
              (tournament.groups || []).map(groupName => {
                const groupTeams = teams.filter(t => t.group === groupName);
                const sortedGroupTeams = getSortedTeams(groupTeams);
                return (
                  <div key={groupName} className="space-y-4 sm:space-y-6">
                    <div className="flex items-center gap-2 sm:gap-4 ml-2 sm:ml-4">
                      <div className="h-6 sm:h-8 w-1.5 sm:w-2 bg-brand-accent rounded-full" />
                      <h3 className="text-lg sm:text-2xl font-display font-black text-brand-ink tracking-tight uppercase">{groupName}</h3>
                    </div>
                    <div className="glass-card overflow-hidden">
                      <div className="overflow-x-auto no-scrollbar">
                        <table className="w-full text-left border-collapse min-w-[450px] sm:min-w-[600px]">
                          <thead>
                            <tr className="border-b border-brand-border bg-brand-ink/5">
                              <th className="px-4 sm:px-8 py-3 sm:py-6 text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">POS</th>
                              <th className="px-4 sm:px-8 py-3 sm:py-6 text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">TEAM</th>
                              <th 
                                onClick={() => handleSort('played')}
                                className="px-3 sm:px-6 py-3 sm:py-6 text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest text-center cursor-pointer hover:text-brand-accent transition-colors"
                              >
                                P {sortConfig.key === 'played' && (sortConfig.direction === 'desc' ? '↓' : '↑')}
                              </th>
                              <th 
                                onClick={() => handleSort('won')}
                                className="px-3 sm:px-6 py-3 sm:py-6 text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest text-center cursor-pointer hover:text-brand-accent transition-colors"
                              >
                                W {sortConfig.key === 'won' && (sortConfig.direction === 'desc' ? '↓' : '↑')}
                              </th>
                              <th 
                                onClick={() => handleSort('lost')}
                                className="px-3 sm:px-6 py-3 sm:py-6 text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest text-center cursor-pointer hover:text-brand-accent transition-colors"
                              >
                                L {sortConfig.key === 'lost' && (sortConfig.direction === 'desc' ? '↓' : '↑')}
                              </th>
                              <th 
                                onClick={() => handleSort('nrr')}
                                className="px-3 sm:px-6 py-3 sm:py-6 text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest text-center cursor-pointer hover:text-brand-accent transition-colors"
                              >
                                NRR {sortConfig.key === 'nrr' && (sortConfig.direction === 'desc' ? '↓' : '↑')}
                              </th>
                              <th 
                                onClick={() => handleSort('points')}
                                className="px-4 sm:px-8 py-3 sm:py-6 text-[7px] sm:text-[10px] font-mono font-bold text-brand-accent uppercase tracking-widest text-right cursor-pointer hover:text-white transition-colors"
                              >
                                PTS {sortConfig.key === 'points' && (sortConfig.direction === 'desc' ? '↓' : '↑')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-brand-border">
                            {sortedGroupTeams.map((team, index) => (
                              <tr 
                                key={team.id} 
                                className={cn(
                                  "hover:bg-brand-ink/5 transition-colors group relative",
                                  index === 0 && sortConfig.key === 'points' && sortConfig.direction === 'desc' && "bg-brand-accent/10 shadow-[inset_4px_0_0_0_#10b981]"
                                )}
                              >
                                <td className="px-4 sm:px-8 py-3 sm:py-6">
                                  <div className="relative inline-block">
                                    <span className={cn(
                                      "w-5 h-5 sm:w-8 sm:h-8 rounded-md sm:rounded-lg flex items-center justify-center text-[8px] sm:text-xs font-black",
                                      index === 0 && sortConfig.key === 'points' && sortConfig.direction === 'desc' ? "bg-brand-accent text-brand-bg shadow-[0_0_15px_rgba(16,185,129,0.3)]" : "bg-brand-ink/5 text-brand-muted"
                                    )}>
                                      {index + 1}
                                    </span>
                                    {index === 0 && sortConfig.key === 'points' && sortConfig.direction === 'desc' && (
                                      <div className="absolute -top-1 -left-1 sm:-top-2 sm:-left-2 w-2.5 h-2.5 sm:w-4 sm:h-4 bg-brand-bg rounded-full flex items-center justify-center border border-brand-accent/30 shadow-lg">
                                        <Trophy size={5} className="sm:size-2 text-brand-accent" />
                                      </div>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 sm:px-8 py-3 sm:py-6">
                                  <div className="flex items-center gap-2 sm:gap-4">
                                    <div className="w-6 h-6 sm:w-10 sm:h-10 bg-brand-bg rounded-md sm:rounded-xl flex items-center justify-center text-brand-muted overflow-hidden border border-brand-border flex-shrink-0">
                                      {team.logoUrl ? (
                                        <img src={team.logoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                      ) : (
                                        <Users size={12} className="sm:size-4" />
                                      )}
                                    </div>
                                    <span className="font-display font-black text-[10px] sm:text-lg group-hover:text-brand-accent transition-colors truncate max-w-[80px] sm:max-w-none">{team.name}</span>
                                    {index === 0 && sortConfig.key === 'points' && sortConfig.direction === 'desc' && (
                                      <div className="hidden sm:flex items-center gap-1 px-2 py-0.5 bg-brand-accent/20 rounded-full border border-brand-accent/30 animate-pulse">
                                        <Trophy size={10} className="text-brand-accent" />
                                        <span className="text-[8px] font-black text-brand-accent tracking-tighter uppercase">LEADER</span>
                                      </div>
                                    )}
                                  </div>
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-6 text-center font-mono font-bold text-brand-muted text-[10px] sm:text-sm">{team.played}</td>
                                <td className="px-3 sm:px-6 py-3 sm:py-6 text-center font-mono font-bold text-brand-ink text-[10px] sm:text-sm">{team.won}</td>
                                <td className="px-3 sm:px-6 py-3 sm:py-6 text-center font-mono font-bold text-brand-muted text-[10px] sm:text-sm">{team.lost}</td>
                                <td className="px-3 sm:px-6 py-3 sm:py-6 text-center font-mono font-bold text-brand-muted text-[10px] sm:text-sm">{team.nrr.toFixed(3)}</td>
                                <td className="px-4 sm:px-8 py-3 sm:py-6 text-right font-display font-black text-xs sm:text-2xl text-brand-accent">{team.points}</td>
                              </tr>
                            ))}
                            {groupTeams.length === 0 && (
                              <tr>
                                <td colSpan={7} className="px-4 sm:px-8 py-8 sm:py-12 text-center text-brand-muted font-mono text-[8px] sm:text-xs tracking-widest uppercase italic">
                                  No teams assigned to this group yet
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="glass-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-brand-border bg-brand-ink/5">
                        <th className="px-3 sm:px-8 py-3 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">POS</th>
                        <th className="px-3 sm:px-8 py-3 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">TEAM</th>
                        <th 
                          onClick={() => handleSort('played')}
                          className="px-2 sm:px-6 py-3 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest text-center cursor-pointer hover:text-brand-accent transition-colors"
                        >
                          P {sortConfig.key === 'played' && (sortConfig.direction === 'desc' ? '↓' : '↑')}
                        </th>
                        <th 
                          onClick={() => handleSort('won')}
                          className="px-2 sm:px-6 py-3 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest text-center cursor-pointer hover:text-brand-accent transition-colors"
                        >
                          W {sortConfig.key === 'won' && (sortConfig.direction === 'desc' ? '↓' : '↑')}
                        </th>
                        <th 
                          onClick={() => handleSort('lost')}
                          className="px-2 sm:px-6 py-3 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest text-center cursor-pointer hover:text-brand-accent transition-colors"
                        >
                          L {sortConfig.key === 'lost' && (sortConfig.direction === 'desc' ? '↓' : '↑')}
                        </th>
                        <th 
                          onClick={() => handleSort('nrr')}
                          className="px-2 sm:px-6 py-3 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest text-center cursor-pointer hover:text-brand-accent transition-colors"
                        >
                          NRR {sortConfig.key === 'nrr' && (sortConfig.direction === 'desc' ? '↓' : '↑')}
                        </th>
                        <th 
                          onClick={() => handleSort('points')}
                          className="px-3 sm:px-8 py-3 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-accent uppercase tracking-widest text-right cursor-pointer hover:text-white transition-colors"
                        >
                          PTS {sortConfig.key === 'points' && (sortConfig.direction === 'desc' ? '↓' : '↑')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border">
                      {getSortedTeams(teams).map((team, index) => (
                        <tr 
                          key={team.id} 
                          className={cn(
                            "hover:bg-brand-ink/5 transition-colors group relative",
                            index === 0 && sortConfig.key === 'points' && sortConfig.direction === 'desc' && "bg-brand-accent/10 shadow-[inset_4px_0_0_0_#10b981]"
                          )}
                        >
                          <td className="px-3 sm:px-8 py-3 sm:py-6">
                            <div className="relative inline-block">
                              <span className={cn(
                                "w-6 h-6 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-[10px] sm:text-xs font-black",
                                index === 0 && sortConfig.key === 'points' && sortConfig.direction === 'desc' ? "bg-brand-accent text-brand-bg shadow-[0_0_15px_rgba(16,185,129,0.3)]" : "bg-brand-ink/5 text-brand-muted"
                              )}>
                                {index + 1}
                              </span>
                              {index === 0 && sortConfig.key === 'points' && sortConfig.direction === 'desc' && (
                                <div className="absolute -top-1.5 -left-1.5 sm:-top-2 sm:-left-2 w-3 h-3 sm:w-4 sm:h-4 bg-brand-bg rounded-full flex items-center justify-center border border-brand-accent/30 shadow-lg">
                                  <Trophy size={6} className="sm:size-2 text-brand-accent" />
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-3 sm:px-8 py-3 sm:py-6">
                            <div className="flex items-center gap-2 sm:gap-4">
                              <div className="w-8 h-8 sm:w-10 sm:h-10 bg-brand-bg rounded-lg sm:rounded-xl flex items-center justify-center text-brand-muted overflow-hidden border border-brand-border">
                                {team.logoUrl ? (
                                  <img src={team.logoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                ) : (
                                  <Users size={12} className="sm:size-4" />
                                )}
                              </div>
                              <span className="font-display font-black text-xs sm:text-lg group-hover:text-brand-accent transition-colors truncate max-w-[60px] sm:max-w-none">{team.name}</span>
                              {index === 0 && sortConfig.key === 'points' && sortConfig.direction === 'desc' && (
                                <div className="hidden sm:flex items-center gap-1 px-2 py-0.5 bg-brand-accent/20 rounded-full border border-brand-accent/30 animate-pulse">
                                  <Trophy size={10} className="text-brand-accent" />
                                  <span className="text-[8px] font-black text-brand-accent tracking-tighter uppercase">LEADER</span>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-2 sm:px-6 py-3 sm:py-6 text-center font-mono font-bold text-brand-muted text-[10px] sm:text-sm">{team.played}</td>
                          <td className="px-2 sm:px-6 py-3 sm:py-6 text-center font-mono font-bold text-brand-ink text-[10px] sm:text-sm">{team.won}</td>
                          <td className="px-2 sm:px-6 py-3 sm:py-6 text-center font-mono font-bold text-brand-muted text-[10px] sm:text-sm">{team.lost}</td>
                          <td className="px-2 sm:px-6 py-3 sm:py-6 text-center font-mono font-bold text-brand-muted text-[10px] sm:text-sm">{team.nrr.toFixed(3)}</td>
                          <td className="px-3 sm:px-8 py-3 sm:py-6 text-right font-display font-black text-sm sm:text-2xl text-brand-accent">{team.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'stats' && (
          <div className="space-y-6 sm:space-y-8">
            {/* Team Performance Overview Section */}
            <div className="glass-card p-4 sm:p-8 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-1 h-full bg-brand-accent" />
              <h3 className="text-lg sm:text-2xl font-display font-black mb-5 sm:mb-8 flex items-center gap-2 sm:gap-3 uppercase tracking-tight">
                <Users className="text-brand-accent sm:size-7" size={20} /> TEAM PERFORMANCE
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
                {teams.map((t) => (
                  <div key={t.id} className="p-3 sm:p-6 rounded-2xl sm:rounded-3xl bg-brand-ink/5 border border-brand-border hover:border-brand-accent/30 transition-all group">
                    <div className="flex items-center gap-2 sm:gap-4 mb-3 sm:mb-4">
                      <div className="w-8 h-8 sm:w-12 sm:h-12 rounded-lg sm:rounded-2xl bg-brand-bg flex items-center justify-center overflow-hidden border border-brand-border shadow-xl flex-shrink-0">
                        {t.logoUrl ? (
                          <img src={t.logoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <Users size={14} className="sm:size-5 text-brand-muted" />
                        )}
                      </div>
                      <div className="font-display font-black text-sm sm:text-lg group-hover:text-brand-accent transition-colors truncate">{t.name}</div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
                      <div className="bg-brand-bg/50 p-1 sm:p-2 rounded-lg sm:rounded-xl border border-brand-border text-center">
                        <div className="text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-0.5 sm:mb-1">W</div>
                        <div className="text-sm sm:text-lg font-display font-black text-brand-accent">{t.won}</div>
                      </div>
                      <div className="bg-brand-bg/50 p-1 sm:p-2 rounded-lg sm:rounded-xl border border-brand-border text-center">
                        <div className="text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-0.5 sm:mb-1">L</div>
                        <div className="text-sm sm:text-lg font-display font-black text-red-500">{t.lost}</div>
                      </div>
                      <div className="bg-brand-bg/50 p-1 sm:p-2 rounded-lg sm:rounded-xl border border-brand-border text-center">
                        <div className="text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-0.5 sm:mb-1">NRR</div>
                        <div className="text-[10px] sm:text-sm font-display font-black text-brand-ink">{t.nrr.toFixed(2)}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-8">
              <div className="glass-card p-4 sm:p-8">
                <h3 className="text-base sm:text-xl font-display font-black mb-5 sm:mb-8 flex items-center gap-2 sm:gap-3 uppercase tracking-tight">
                  <Trophy className="text-brand-accent sm:size-6" size={18} /> TOP RUN SCORERS
                </h3>
                <div className="space-y-2 sm:space-y-4">
                  {[...players].sort((a, b) => b.runs - a.runs).slice(0, 5).map((p, i) => (
                    <div 
                      key={p.id} 
                      onClick={() => setViewingPlayerId(p.id)}
                      className="flex items-center justify-between p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-brand-ink/5 border border-brand-border group hover:border-brand-accent/30 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 sm:gap-4">
                        <div className={cn(
                          "w-8 h-8 sm:w-12 sm:h-12 rounded-full flex items-center justify-center font-black text-[10px] sm:text-sm relative overflow-hidden border-2",
                          i === 0 ? "border-brand-accent shadow-[0_0_15px_rgba(16,185,129,0.3)]" : "border-brand-border"
                        )}>
                          {p.photoUrl ? (
                            <img src={p.photoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="bg-brand-bg w-full h-full flex items-center justify-center text-brand-muted">{i + 1}</div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm sm:text-lg group-hover:text-brand-accent transition-colors truncate max-w-[100px] sm:max-w-none">{p.name}</div>
                          <div className="text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest truncate max-w-[80px] sm:max-w-none">{teams.find(t => t.id === p.teamId)?.name}</div>
                        </div>
                      </div>
                      <div className="text-lg sm:text-2xl font-display font-black text-brand-accent italic">{p.runs}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="glass-card p-4 sm:p-8">
                <h3 className="text-base sm:text-xl font-display font-black mb-5 sm:mb-8 flex items-center gap-2 sm:gap-3 uppercase tracking-tight">
                  <Activity className="text-brand-accent sm:size-6" size={18} /> TOP WICKET TAKERS
                </h3>
                <div className="space-y-2 sm:space-y-4">
                  {[...players].sort((a, b) => b.wickets - a.wickets).slice(0, 5).map((p, i) => (
                    <div 
                      key={p.id} 
                      onClick={() => setViewingPlayerId(p.id)}
                      className="flex items-center justify-between p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-brand-ink/5 border border-brand-border group hover:border-brand-accent/30 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 sm:gap-4">
                        <div className={cn(
                          "w-8 h-8 sm:w-12 sm:h-12 rounded-full flex items-center justify-center font-black text-[10px] sm:text-sm relative overflow-hidden border-2",
                          i === 0 ? "border-brand-accent shadow-[0_0_15px_rgba(16,185,129,0.3)]" : "border-brand-border"
                        )}>
                          {p.photoUrl ? (
                            <img src={p.photoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="bg-brand-bg w-full h-full flex items-center justify-center text-brand-muted">{i + 1}</div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm sm:text-lg group-hover:text-brand-accent transition-colors truncate max-w-[100px] sm:max-w-none">{p.name}</div>
                          <div className="text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest truncate max-w-[80px] sm:max-w-none">{teams.find(t => t.id === p.teamId)?.name}</div>
                        </div>
                      </div>
                      <div className="text-lg sm:text-2xl font-display font-black text-brand-accent italic">{p.wickets}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="glass-card overflow-hidden">
              <div className="p-4 sm:p-8 border-b border-brand-border flex flex-col xl:flex-row xl:items-center justify-between gap-4 sm:gap-8 bg-brand-ink/5">
                <div className="flex flex-col lg:flex-row lg:items-center gap-4 sm:gap-6 flex-1">
                  <h3 className="text-lg sm:text-2xl font-display font-black tracking-tight whitespace-nowrap uppercase">PLAYER STATISTICS</h3>
                  <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4 w-full">
                    <div className="relative group flex-1 w-full">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-accent transition-colors sm:size-[18px]" size={14} />
                      <input 
                        type="text"
                        placeholder="SEARCH PLAYER..."
                        value={playerSearchQuery}
                        onChange={(e) => setPlayerSearchQuery(e.target.value)}
                        className="bg-brand-bg/50 border border-brand-border rounded-xl sm:rounded-2xl pl-9 sm:pl-12 pr-4 sm:pr-6 py-2 sm:py-3 text-[10px] sm:text-xs font-mono font-bold tracking-widest focus:border-brand-accent outline-none transition-all w-full uppercase"
                      />
                    </div>
                    <div className="flex items-center gap-2 sm:gap-4 w-full sm:w-auto">
                      <select 
                        value={playerTeamFilter} 
                        onChange={(e) => setPlayerTeamFilter(e.target.value)}
                        className="flex-1 sm:flex-none bg-brand-bg/50 border border-brand-border rounded-xl sm:rounded-2xl px-3 sm:px-6 py-2 sm:py-3 text-[8px] sm:text-[10px] font-mono font-bold tracking-widest focus:border-brand-accent outline-none transition-all uppercase appearance-none cursor-pointer"
                      >
                        <option value="">ALL TEAMS</option>
                        {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                      <select 
                        value={playerRoleFilter} 
                        onChange={(e) => setPlayerRoleFilter(e.target.value)}
                        className="flex-1 sm:flex-none bg-brand-bg/50 border border-brand-border rounded-xl sm:rounded-2xl px-3 sm:px-6 py-2 sm:py-3 text-[8px] sm:text-[10px] font-mono font-bold tracking-widest focus:border-brand-accent outline-none transition-all uppercase appearance-none cursor-pointer"
                      >
                        <option value="">ALL ROLES</option>
                        <option value="batsman">BATSMAN</option>
                        <option value="bowler">BOWLER</option>
                        <option value="all-rounder">ALL-ROUNDER</option>
                        <option value="wicket-keeper">WICKET-KEEPER</option>
                      </select>
                    </div>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4">
                  {selectedPlayerIds.length > 0 && (
                    <Button 
                      onClick={() => setShowComparison(true)}
                      className="brutal-button bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg px-4 sm:px-6 h-9 sm:h-11 text-[9px] sm:text-xs w-full sm:w-auto"
                    >
                      COMPARE {selectedPlayerIds.length} PLAYERS
                    </Button>
                  )}
                  <div className="flex bg-brand-bg/50 p-1 rounded-xl sm:rounded-2xl border border-brand-border shadow-xl overflow-x-auto max-w-full no-scrollbar w-full sm:w-auto">
                    <button
                      onClick={() => handleStatsSort('runs')}
                      className={cn(
                        "px-3 sm:px-4 py-2 rounded-xl text-[8px] sm:text-[10px] font-mono font-bold uppercase tracking-widest transition-all whitespace-nowrap",
                        statsSortBy === 'runs' ? "bg-brand-accent text-brand-bg shadow-[0_0_15px_rgba(16,185,129,0.3)]" : "text-brand-muted hover:text-brand-ink"
                      )}
                    >
                      RUNS {statsSortBy === 'runs' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                    </button>
                    <button
                      onClick={() => handleStatsSort('wickets')}
                      className={cn(
                        "px-3 sm:px-4 py-2 rounded-xl text-[8px] sm:text-[10px] font-mono font-bold uppercase tracking-widest transition-all whitespace-nowrap",
                        statsSortBy === 'wickets' ? "bg-brand-accent text-brand-bg shadow-[0_0_15px_rgba(16,185,129,0.3)]" : "text-brand-muted hover:text-brand-ink"
                      )}
                    >
                      WKTS {statsSortBy === 'wickets' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                    </button>
                    <button
                      onClick={() => handleStatsSort('avg')}
                      className={cn(
                        "px-3 sm:px-4 py-2 rounded-xl text-[8px] sm:text-[10px] font-mono font-bold uppercase tracking-widest transition-all whitespace-nowrap",
                        statsSortBy === 'avg' ? "bg-brand-accent text-brand-bg shadow-[0_0_15px_rgba(16,185,129,0.3)]" : "text-brand-muted hover:text-brand-ink"
                      )}
                    >
                      AVG {statsSortBy === 'avg' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                    </button>
                    <button
                      onClick={() => handleStatsSort('sr')}
                      className={cn(
                        "px-3 sm:px-4 py-2 rounded-xl text-[8px] sm:text-[10px] font-mono font-bold uppercase tracking-widest transition-all whitespace-nowrap",
                        statsSortBy === 'sr' ? "bg-brand-accent text-brand-bg shadow-[0_0_15px_rgba(16,185,129,0.3)]" : "text-brand-muted hover:text-brand-ink"
                      )}
                    >
                      SR {statsSortBy === 'sr' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                    </button>
                    <button
                      onClick={() => handleStatsSort('econ')}
                      className={cn(
                        "px-3 sm:px-4 py-2 rounded-xl text-[8px] sm:text-[10px] font-mono font-bold uppercase tracking-widest transition-all whitespace-nowrap",
                        statsSortBy === 'econ' ? "bg-brand-accent text-brand-bg shadow-[0_0_15px_rgba(16,185,129,0.3)]" : "text-brand-muted hover:text-brand-ink"
                      )}
                    >
                      ECON {statsSortBy === 'econ' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                    </button>
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto no-scrollbar">
                <table className="w-full text-left border-collapse min-w-[800px] sm:min-w-[1000px]">
                  <thead>
                    <tr className="bg-brand-ink/5">
                      <th className="px-4 sm:px-6 py-4 sm:py-6 border-b border-brand-border"></th>
                      <th className="px-4 sm:px-8 py-4 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest border-b border-brand-border">PLAYER</th>
                      <th className="px-4 sm:px-8 py-4 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest border-b border-brand-border">TEAM</th>
                      <th 
                        onClick={() => handleStatsSort('runs')}
                        className="px-3 sm:px-6 py-4 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest border-b border-brand-border text-center cursor-pointer hover:text-brand-accent transition-colors"
                      >
                        RUNS {statsSortBy === 'runs' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                      </th>
                      <th 
                        onClick={() => handleStatsSort('avg')}
                        className="px-3 sm:px-6 py-4 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest border-b border-brand-border text-center cursor-pointer hover:text-brand-accent transition-colors"
                      >
                        AVG {statsSortBy === 'avg' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                      </th>
                      <th 
                        onClick={() => handleStatsSort('sr')}
                        className="px-3 sm:px-6 py-4 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest border-b border-brand-border text-center cursor-pointer hover:text-brand-accent transition-colors"
                      >
                        SR {statsSortBy === 'sr' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                      </th>
                      <th 
                        onClick={() => handleStatsSort('wickets')}
                        className="px-3 sm:px-6 py-4 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest border-b border-brand-border text-center cursor-pointer hover:text-brand-accent transition-colors"
                      >
                        WKTS {statsSortBy === 'wickets' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                      </th>
                      <th 
                        onClick={() => handleStatsSort('runsConceded')}
                        className="px-3 sm:px-6 py-4 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest border-b border-brand-border text-center cursor-pointer hover:text-brand-accent transition-colors"
                      >
                        RC {statsSortBy === 'runsConceded' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                      </th>
                      <th 
                        onClick={() => handleStatsSort('econ')}
                        className="px-3 sm:px-6 py-4 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest border-b border-brand-border text-center cursor-pointer hover:text-brand-accent transition-colors"
                      >
                        ECON {statsSortBy === 'econ' && (statsSortDirection === 'desc' ? '↓' : '↑')}
                      </th>
                      {isOrganizer && (
                        <th className="px-4 sm:px-8 py-4 sm:py-6 text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest border-b border-brand-border text-center">BIO</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border">
                    {[...players]
                      .filter(p => {
                        const matchesName = p.name.toLowerCase().includes(playerSearchQuery.toLowerCase());
                        const matchesTeam = !playerTeamFilter || p.teamId === playerTeamFilter;
                        const matchesRole = !playerRoleFilter || p.role === playerRoleFilter;
                        return matchesName && matchesTeam && matchesRole;
                      })
                      .sort((a, b) => {
                        let valA = 0;
                        let valB = 0;

                        if (statsSortBy === 'runs') {
                          valA = a.runs;
                          valB = b.runs;
                        } else if (statsSortBy === 'wickets') {
                          valA = a.wickets;
                          valB = b.wickets;
                        } else if (statsSortBy === 'avg') {
                          valA = a.inningsPlayed > 0 ? a.runs / a.inningsPlayed : 0;
                          valB = b.inningsPlayed > 0 ? b.runs / b.inningsPlayed : 0;
                        } else if (statsSortBy === 'sr') {
                          valA = a.ballsFaced > 0 ? (a.runs / a.ballsFaced) * 100 : 0;
                          valB = b.ballsFaced > 0 ? (b.runs / b.ballsFaced) * 100 : 0;
                        } else if (statsSortBy === 'runsConceded') {
                          valA = a.runsConceded;
                          valB = b.runsConceded;
                        } else if (statsSortBy === 'econ') {
                          valA = a.ballsBowled > 0 ? a.runsConceded / (a.ballsBowled / 6) : 999;
                          valB = b.ballsBowled > 0 ? b.runsConceded / (b.ballsBowled / 6) : 999;
                        }

                        if (valA < valB) return statsSortDirection === 'asc' ? -1 : 1;
                        if (valA > valB) return statsSortDirection === 'asc' ? 1 : -1;
                        return 0;
                      })
                      .map((p) => {
                        const team = teams.find(t => t.id === p.teamId);
                        const avg = p.inningsPlayed > 0 ? (p.runs / p.inningsPlayed).toFixed(2) : '-';
                        const sr = p.ballsFaced > 0 ? ((p.runs / p.ballsFaced) * 100).toFixed(2) : '-';
                        const econ = p.ballsBowled > 0 ? (p.runsConceded / (p.ballsBowled / 6)).toFixed(2) : '-';

                        return (
                          <tr key={p.id} className={cn(
                            "hover:bg-brand-ink/5 transition-colors group",
                            selectedPlayerIds.includes(p.id) && "bg-brand-accent/5"
                          )}>
                            <td className="px-4 sm:px-6 py-4 sm:py-6 text-center">
                              <input 
                                type="checkbox" 
                                checked={selectedPlayerIds.includes(p.id)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    if (selectedPlayerIds.length < 4) {
                                      setSelectedPlayerIds([...selectedPlayerIds, p.id]);
                                    } else {
                                      alert('You can compare a maximum of 4 players.');
                                    }
                                  } else {
                                    setSelectedPlayerIds(selectedPlayerIds.filter(id => id !== p.id));
                                  }
                                }}
                                className="w-4 h-4 sm:w-5 sm:h-5 rounded-lg border-brand-border bg-brand-bg text-brand-accent focus:ring-brand-accent transition-all"
                              />
                            </td>
                            <td className="px-4 sm:px-8 py-4 sm:py-6">
                              <div className="flex items-center gap-3 sm:gap-4">
                                <div className="relative group/photo">
                                  <div className="w-8 h-8 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-brand-bg flex items-center justify-center overflow-hidden border border-brand-border shadow-xl flex-shrink-0">
                                    {uploadingPlayerId === p.id ? (
                                      <div className="w-full h-full flex items-center justify-center bg-brand-bg/80">
                                        <div className="w-4 h-4 sm:w-5 sm:h-5 border-2 border-brand-accent border-t-transparent rounded-full animate-spin" />
                                      </div>
                                    ) : p.photoUrl ? (
                                      <img src={p.photoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                    ) : (
                                      <Users size={16} className="sm:size-5 text-brand-muted" />
                                    )}
                                  </div>
                                  {isOrganizer && (
                                    <label className="absolute inset-0 flex items-center justify-center bg-brand-bg/60 opacity-0 group-hover/photo:opacity-100 cursor-pointer rounded-xl sm:rounded-2xl transition-opacity">
                                      <Plus size={14} className="sm:size-4 text-brand-accent" />
                                      <input 
                                        type="file" 
                                        className="hidden" 
                                        accept="image/*"
                                        onChange={(e) => {
                                          const file = e.target.files?.[0];
                                          if (file) handleUpdatePlayerPhoto(p.id, file);
                                        }}
                                      />
                                    </label>
                                  )}
                                </div>
                                <div>
                                  <div className="font-display font-black text-sm sm:text-lg group-hover:text-brand-accent transition-colors truncate max-w-[100px] sm:max-w-none">{p.name}</div>
                                  <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1">{p.role}</div>
                                  {p.bio && (
                                    <div className="text-[9px] sm:text-[11px] text-brand-muted max-w-[150px] sm:max-w-[200px] line-clamp-2 italic leading-tight">
                                      "{p.bio}"
                                    </div>
                                  )}
                                  {isOrganizer && (
                                    <button 
                                      onClick={() => {
                                        setEditingBioPlayerId(p.id);
                                        setTempBio(p.bio || '');
                                      }}
                                      className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-accent hover:text-white mt-1.5 sm:mt-2 uppercase tracking-widest flex items-center gap-1"
                                    >
                                      <Settings size={10} className="sm:size-3" /> {p.bio ? 'EDIT BIO' : '+ ADD BIO'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 sm:px-8 py-4 sm:py-6">
                              <div className="flex items-center gap-2 sm:gap-3">
                                <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-brand-bg flex items-center justify-center overflow-hidden border border-brand-border flex-shrink-0">
                                  {team?.logoUrl ? (
                                    <img src={team.logoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                  ) : (
                                    <Users size={10} className="sm:size-3 text-brand-muted" />
                                  )}
                                </div>
                                <span className="text-[10px] sm:text-xs font-mono font-bold text-brand-muted uppercase tracking-widest truncate max-w-[80px] sm:max-w-[100px]">{team?.name}</span>
                              </div>
                            </td>
                            <td className="px-3 sm:px-6 py-4 sm:py-6 text-center">
                              <span className={cn(
                                "inline-block px-2 sm:px-3 py-1 rounded-lg font-mono font-black text-xs sm:text-sm",
                                statsSortBy === 'runs' ? "bg-brand-accent/20 text-brand-accent" : "text-brand-muted"
                              )}>
                                {p.runs}
                              </span>
                            </td>
                            <td className="px-3 sm:px-6 py-4 sm:py-6 text-center">
                              <span className={cn(
                                "inline-block px-2 sm:px-3 py-1 rounded-lg font-mono font-black text-xs sm:text-sm",
                                statsSortBy === 'avg' ? "bg-brand-accent/20 text-brand-accent" : "text-brand-muted"
                              )}>
                                {avg}
                              </span>
                            </td>
                            <td className="px-3 sm:px-6 py-4 sm:py-6 text-center">
                              <span className={cn(
                                "inline-block px-2 sm:px-3 py-1 rounded-lg font-mono font-black text-xs sm:text-sm",
                                statsSortBy === 'sr' ? "bg-brand-accent/20 text-brand-accent" : "text-brand-muted"
                              )}>
                                {sr}
                              </span>
                            </td>
                            <td className="px-3 sm:px-6 py-4 sm:py-6 text-center">
                              <span className={cn(
                                "inline-block px-2 sm:px-3 py-1 rounded-lg font-mono font-black text-xs sm:text-sm",
                                statsSortBy === 'wickets' ? "bg-brand-accent/20 text-brand-accent" : "text-brand-muted"
                              )}>
                                {p.wickets}
                              </span>
                            </td>
                            <td className="px-3 sm:px-6 py-4 sm:py-6 text-center">
                              <span className={cn(
                                "inline-block px-2 sm:px-3 py-1 rounded-lg font-mono font-black text-xs sm:text-sm",
                                statsSortBy === 'runsConceded' ? "bg-brand-accent/20 text-brand-accent" : "text-brand-muted"
                              )}>
                                {p.runsConceded}
                              </span>
                            </td>
                            <td className="px-3 sm:px-6 py-4 sm:py-6 text-center">
                              <span className={cn(
                                "inline-block px-2 sm:px-3 py-1 rounded-lg font-mono font-black text-xs sm:text-sm",
                                statsSortBy === 'econ' ? "bg-brand-accent/20 text-brand-accent" : "text-brand-muted"
                              )}>
                                {econ}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'match-center' && (
          <div className="grid grid-cols-1 gap-6 sm:gap-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <h2 className="text-2xl sm:text-3xl font-display font-black tracking-tight uppercase">MATCH CENTER</h2>
              <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] bg-brand-ink/5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full border border-brand-border w-fit">
                ORGANIZER DASHBOARD
              </div>
            </div>
            
            {matches.length === 0 ? (
              <div className="text-center py-16 sm:py-24 glass-card border-dashed border-brand-border text-brand-muted">
                <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-brand-ink/5 flex items-center justify-center mx-auto mb-4 sm:mb-6">
                  <Calendar size={24} className="sm:size-8 opacity-20" />
                </div>
                <div className="font-display font-black text-lg sm:text-xl mb-1 sm:mb-2">NO MATCHES SCHEDULED</div>
                <div className="text-xs sm:text-sm opacity-60">Add matches to start managing the tournament.</div>
              </div>
            ) : (
              matches.map((m) => {
                const team1 = teams.find(t => t.id === m.team1Id);
                const team2 = teams.find(t => t.id === m.team2Id);
                
                  return (
                    <div key={m.id} className="glass-card p-4 sm:p-8 hover:bg-brand-ink/5 transition-all group">
                      <div className="flex flex-col lg:flex-row justify-between gap-8 sm:gap-10">
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-2 sm:gap-4 mb-4 sm:mb-8">
                            <div className={cn(
                              "px-2 sm:px-4 py-0.5 sm:py-1.5 rounded-full text-[7px] sm:text-[10px] font-mono font-black uppercase tracking-widest",
                              m.status === 'live' ? "bg-brand-accent text-brand-bg shadow-[0_0_15px_rgba(16,185,129,0.3)]" : 
                              m.status === 'completed' ? "bg-brand-ink/20 text-brand-ink" : "bg-brand-ink/5 text-brand-muted"
                            )}>
                              {m.status.toUpperCase()}
                            </div>
                            <span className="text-[8px] sm:text-xs text-brand-muted font-mono font-bold uppercase tracking-widest">
                              {format(new Date(m.date), 'MMM d, yyyy • h:mm a')}
                            </span>
                            {m.venue && (
                              <span className="text-[8px] sm:text-xs text-brand-muted font-bold flex items-center gap-1 sm:gap-2 bg-brand-ink/5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-lg">
                                <MapPin size={10} className="sm:size-3.5 text-brand-accent" /> {m.venue.toUpperCase()}
                              </span>
                            )}
                            {isOrganizer && m.status !== 'completed' && (
                              <button 
                                onClick={() => setEditingMatchId(m.id)}
                                className="text-brand-accent hover:text-white transition-colors text-[7px] sm:text-[10px] font-mono font-bold uppercase tracking-widest sm:ml-auto flex items-center gap-1 sm:gap-2"
                              >
                                <Settings size={10} className="sm:size-3.5" /> EDIT DETAILS
                              </button>
                            )}
                          </div>
                          
                          <div className="flex items-center justify-center lg:justify-start gap-4 sm:gap-12 mb-6 sm:mb-10">
                            <div className="text-center group/team">
                              <div className="w-12 h-12 sm:w-24 sm:h-24 rounded-xl sm:rounded-3xl bg-brand-bg flex items-center justify-center mb-2 sm:mb-4 mx-auto overflow-hidden border border-brand-border shadow-2xl group-hover/team:border-brand-accent/30 transition-all">
                                {team1?.logoUrl ? (
                                  <img src={team1.logoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                ) : (
                                  <Users size={16} className="sm:size-10 text-brand-muted" />
                                )}
                              </div>
                              <div className="font-display font-black text-xs sm:text-lg tracking-tight group-hover:text-brand-accent transition-colors truncate max-w-[80px] sm:max-w-none">{team1?.name}</div>
                            </div>
                            <div className="text-xl sm:text-5xl font-display font-black text-brand-ink/5 italic select-none">VS</div>
                            <div className="text-center group/team">
                              <div className="w-12 h-12 sm:w-24 sm:h-24 rounded-xl sm:rounded-3xl bg-brand-bg flex items-center justify-center mb-2 sm:mb-4 mx-auto overflow-hidden border border-brand-border shadow-2xl group-hover/team:border-brand-accent/30 transition-all">
                                {team2?.logoUrl ? (
                                  <img src={team2.logoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                ) : (
                                  <Users size={16} className="sm:size-10 text-brand-muted" />
                                )}
                              </div>
                              <div className="font-display font-black text-xs sm:text-lg tracking-tight group-hover:text-brand-accent transition-colors truncate max-w-[80px] sm:max-w-none">{team2?.name}</div>
                            </div>
                          </div>
                        
                          {(m.status === 'live' || m.status === 'completed') && (
                            <div className="bg-brand-ink/5 p-3 sm:p-8 rounded-xl sm:rounded-[2rem] border border-brand-border">
                              <div className="grid grid-cols-2 gap-4 sm:gap-12 text-center">
                                <div>
                                  <div className="text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] mb-1 sm:mb-3 truncate">{team1?.name}</div>
                                  <div className="text-xl sm:text-4xl font-display font-black tracking-tighter text-brand-accent">{m.score1?.runs || 0} / {m.score1?.wickets || 0}</div>
                                  <div className="text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted mt-0.5 sm:mt-2 uppercase tracking-widest">OVERS: {m.score1?.overs}.{m.score1?.balls}</div>
                                </div>
                                <div className="border-l border-brand-border">
                                  <div className="text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] mb-1 sm:mb-3 truncate">{team2?.name}</div>
                                  <div className="text-xl sm:text-4xl font-display font-black tracking-tighter text-brand-accent">{m.score2?.runs || 0} / {m.score2?.wickets || 0}</div>
                                  <div className="text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted mt-0.5 sm:mt-2 uppercase tracking-widest">OVERS: {m.score2?.overs}.{m.score2?.balls}</div>
                                </div>
                              </div>
                              {m.result && (
                                <div className="mt-4 sm:mt-8 pt-3 sm:pt-6 border-t border-brand-border text-center font-display font-black text-brand-accent text-xs sm:text-lg uppercase tracking-widest italic">
                                  {m.result}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {isOrganizer && m.status === 'scheduled' && (
                          <div className="lg:w-[320px] xl:w-[400px] bg-brand-ink/5 p-4 sm:p-8 rounded-xl sm:rounded-[2.5rem] border border-brand-border shadow-2xl">
                            <h4 className="font-display font-black text-xs sm:text-lg uppercase tracking-tight mb-4 sm:mb-8 flex items-center gap-2 sm:gap-3">
                              <Settings size={14} className="sm:size-5 text-brand-accent" /> PRE-MATCH SETUP
                            </h4>
                            <form onSubmit={async (e) => {
                              e.preventDefault();
                              const formData = new FormData(e.currentTarget);
                              try {
                                const matchRef = doc(db, 'tournaments', tournament.id, 'matches', m.id);
                                await updateDoc(matchRef, {
                                  venue: formData.get('venue'),
                                  tossWinner: formData.get('tossWinner'),
                                  tossDecision: formData.get('tossDecision'),
                                  status: 'live'
                                });
                                setSelectedMatchId(m.id);
                              } catch (error) {
                                handleFirestoreError(error, OperationType.UPDATE, `matches/${m.id}`);
                              }
                            }} className="space-y-3 sm:space-y-6">
                              <div>
                                <label className="block text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1 sm:mb-3">STADIUM / VENUE</label>
                                <input 
                                  name="venue" 
                                  defaultValue={m.venue} 
                                  required 
                                  placeholder="ENTER STADIUM NAME"
                                  className="w-full bg-brand-bg border border-brand-border rounded-lg sm:rounded-2xl px-3 sm:px-5 py-2 sm:py-4 text-[10px] sm:text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all placeholder:text-brand-muted/30"
                                />
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                                <div>
                                  <label className="block text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1 sm:mb-3">TOSS WINNER</label>
                                  <select name="tossWinner" required className="w-full bg-brand-bg border border-brand-border rounded-lg sm:rounded-2xl px-3 sm:px-5 py-2 sm:py-4 text-[10px] sm:text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none">
                                    <option value={m.team1Id}>{team1?.name}</option>
                                    <option value={m.team2Id}>{team2?.name}</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[7px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1 sm:mb-3">DECISION</label>
                                  <select name="tossDecision" required className="w-full bg-brand-bg border border-brand-border rounded-lg sm:rounded-2xl px-3 sm:px-5 py-2 sm:py-4 text-[10px] sm:text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none">
                                    <option value="bat">BAT FIRST</option>
                                    <option value="bowl">BOWL FIRST</option>
                                  </select>
                                </div>
                              </div>
                              <Button type="submit" className="brutal-button w-full py-3 sm:py-6 font-black uppercase tracking-widest text-[10px] sm:text-sm bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg">
                                INITIALIZE SCORING
                              </Button>
                            </form>
                          </div>
                        )}
                      
                        {isOrganizer && m.status === 'live' && (
                          <div className="lg:w-[320px] xl:w-[400px] flex flex-col justify-center gap-4 sm:gap-6">
                            <Button 
                              onClick={() => setSelectedMatchId(m.id)} 
                              className="brutal-button w-full py-4 sm:py-8 font-black uppercase tracking-widest text-xs sm:text-sm bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg"
                            >
                              CONTINUE SCORING
                            </Button>
                            <div className="text-center text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.3em] animate-pulse">
                              MATCH IS CURRENTLY LIVE
                            </div>
                          </div>
                        )}

                        {m.status === 'completed' && (
                          <div className="lg:w-[320px] xl:w-[400px] flex flex-col justify-center text-center">
                            <div className="p-6 sm:p-10 rounded-xl sm:rounded-[2.5rem] border border-brand-border bg-brand-ink/5 shadow-2xl">
                              <Trophy className="mx-auto text-brand-accent mb-2 sm:mb-4 size-8 sm:size-12" />
                              <div className="font-display font-black text-sm sm:text-xl uppercase tracking-tight mb-1 sm:mb-2">MATCH CONCLUDED</div>
                              <div className="text-[10px] sm:text-sm font-bold text-brand-muted uppercase tracking-widest">{m.result}</div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        )}

        {activeTab === 'settings' && isOrganizer && (
          <div className="max-w-4xl mx-auto">
            <div className="glass-card p-6 sm:p-12 rounded-[2rem] sm:rounded-[3rem] border border-brand-border relative overflow-hidden">
              <div className="absolute top-0 right-0 p-12 opacity-5 pointer-events-none">
                <Settings size={120} className="text-brand-accent" />
              </div>
              
              <div className="relative z-10">
                <div className="flex items-center gap-4 mb-12">
                  <div className="w-12 h-12 rounded-2xl bg-brand-accent/10 flex items-center justify-center">
                    <Settings className="text-brand-accent" size={24} />
                  </div>
                  <div>
                    <h2 className="text-3xl font-display font-black uppercase tracking-tight">TOURNAMENT SETTINGS</h2>
                    <p className="text-brand-muted text-sm font-mono font-bold uppercase tracking-widest">MANAGE YOUR COMPETITION</p>
                  </div>
                </div>

                <form onSubmit={handleUpdateTournament} className="space-y-10">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-4">
                      <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">TOURNAMENT NAME</label>
                      <input
                        type="text"
                        defaultValue={tournament.name}
                        name="name"
                        required
                        className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-5 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all placeholder:text-brand-muted/30"
                      />
                    </div>
                    <div className="space-y-4">
                      <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">LOCATION / CITY</label>
                      <input
                        type="text"
                        defaultValue={tournament.location}
                        name="location"
                        required
                        className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-5 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all placeholder:text-brand-muted/30"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    <div className="space-y-4">
                      <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">START DATE</label>
                      <input
                        type="date"
                        defaultValue={tournament.startDate}
                        name="startDate"
                        required
                        className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-5 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all"
                      />
                    </div>
                    <div className="space-y-4">
                      <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">END DATE</label>
                      <input
                        type="date"
                        defaultValue={tournament.endDate}
                        name="endDate"
                        required
                        className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-5 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all"
                      />
                    </div>
                    <div className="space-y-4">
                      <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">MATCH FORMAT</label>
                      <select 
                        value={editFormat}
                        onChange={(e) => setEditFormat(e.target.value)}
                        className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-5 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none cursor-pointer"
                      >
                        <option value="20">T20 (20 OVERS)</option>
                        <option value="50">ODI (50 OVERS)</option>
                        <option value="10">T10 (10 OVERS)</option>
                        <option value="8">8 OVERS</option>
                        <option value="6">6 OVERS</option>
                        <option value="5">T5 (5 OVERS)</option>
                        <option value="90">TEST (90 OVERS/DAY)</option>
                        <option value="custom">CUSTOM OVERS</option>
                      </select>
                    </div>
                    {editFormat === 'custom' && (
                      <div className="space-y-4">
                        <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">CUSTOM OVERS</label>
                        <input
                          type="number"
                          value={editCustomOvers}
                          onChange={(e) => setEditCustomOvers(e.target.value)}
                          required
                          className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-5 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all"
                        />
                      </div>
                    )}
                    <div className="space-y-4">
                      <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">TOURNAMENT TYPE</label>
                      <select 
                        value={editType}
                        onChange={(e) => setEditType(e.target.value as any)}
                        className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-5 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none cursor-pointer"
                      >
                        <option value="league">LEAGUE (SINGLE TABLE)</option>
                        <option value="group-wise">GROUP-WISE (MULTIPLE GROUPS)</option>
                      </select>
                    </div>
                    {editType === 'group-wise' && (
                      <div className="space-y-4">
                        <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">GROUPS (COMMA SEPARATED)</label>
                        <input
                          type="text"
                          value={editGroups}
                          onChange={(e) => setEditGroups(e.target.value)}
                          required
                          className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-5 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all"
                          placeholder="e.g. GROUP A, GROUP B"
                        />
                      </div>
                    )}
                  </div>

                  {isSuperAdmin && (
                    <div className="space-y-10 pt-6 border-t border-brand-border">
                      <div className="space-y-4">
                        <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">PRIMARY ORGANIZER</label>
                        <select 
                          name="organizerId" 
                          defaultValue={tournament.organizerId}
                          className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-5 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none cursor-pointer"
                        >
                          {allAdmins.map(admin => (
                            <option key={admin.id} value={admin.id}>{admin.displayName || admin.email} ({admin.role.toUpperCase()})</option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-4">
                        <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">CO-ORGANIZERS (SELECT MULTIPLE)</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-brand-ink/5 p-6 rounded-3xl border border-brand-border">
                          {allAdmins.filter(a => a.id !== tournament.organizerId).map(admin => (
                            <label key={admin.id} className="flex items-center gap-3 p-3 rounded-xl hover:bg-brand-ink/5 transition-colors cursor-pointer group">
                              <input 
                                type="checkbox" 
                                name="coOrganizers" 
                                value={admin.id}
                                defaultChecked={tournament.coOrganizers?.includes(admin.id)}
                                className="w-5 h-5 rounded-lg border-brand-border bg-brand-bg text-brand-accent focus:ring-brand-accent transition-all cursor-pointer"
                              />
                              <div className="flex flex-col">
                                <span className="text-sm font-bold group-hover:text-brand-accent transition-colors">{admin.displayName || admin.email}</span>
                                <span className="text-[10px] font-mono text-brand-muted uppercase tracking-widest">{admin.role}</span>
                              </div>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {isSuperAdmin && (
                    <div className="space-y-10 pt-6 border-t border-brand-border">
                      <div className="space-y-4">
                        <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">PRIMARY ORGANIZER</label>
                        <select 
                          name="organizerId" 
                          defaultValue={tournament.organizerId}
                          className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-5 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none cursor-pointer"
                        >
                          {allAdmins.map(admin => (
                            <option key={admin.id} value={admin.id}>{admin.displayName || admin.email} ({admin.role.toUpperCase()})</option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-4">
                        <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-[0.2em] ml-2">CO-ORGANIZERS (SELECT MULTIPLE)</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-brand-ink/5 p-6 rounded-3xl border border-brand-border">
                          {allAdmins.filter(a => a.id !== tournament.organizerId).map(admin => (
                            <label key={admin.id} className="flex items-center gap-3 p-3 rounded-xl hover:bg-brand-ink/5 transition-colors cursor-pointer group">
                              <input 
                                type="checkbox" 
                                name="coOrganizers" 
                                value={admin.id}
                                defaultChecked={tournament.coOrganizers?.includes(admin.id)}
                                className="w-5 h-5 rounded-lg border-brand-border bg-brand-bg text-brand-accent focus:ring-brand-accent transition-all cursor-pointer"
                              />
                              <div className="flex flex-col">
                                <span className="text-sm font-bold group-hover:text-brand-accent transition-colors">{admin.displayName || admin.email}</span>
                                <span className="text-[10px] font-mono text-brand-muted uppercase tracking-widest">{admin.role}</span>
                              </div>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="pt-6">
                    <Button 
                      type="submit" 
                      disabled={isUpdating}
                      className="brutal-button w-full bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg py-8 text-sm font-black tracking-[0.2em]"
                    >
                      {isUpdating ? 'SAVING CHANGES...' : 'SAVE SETTINGS'}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {showPlayerModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-brand-bg/80 backdrop-blur-xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            className="glass-card p-6 sm:p-10 w-full max-w-md rounded-[2.5rem] border border-brand-border shadow-2xl relative max-h-[90vh] overflow-y-auto"
          >
            <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
              <Users size={80} className="text-brand-accent" />
            </div>
            
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-2xl font-display font-black uppercase tracking-tight">ADD PLAYER</h2>
                <button onClick={() => setShowPlayerModal(false)} className="text-brand-muted hover:text-white transition-colors">
                  <X size={24} />
                </button>
              </div>

              <form onSubmit={handleAddPlayer} className="space-y-6">
                <div className="space-y-3">
                  <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">PLAYER NAME</label>
                  <input 
                    name="name" 
                    required 
                    placeholder="ENTER FULL NAME"
                    className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all placeholder:text-brand-muted/30"
                  />
                </div>
                <div className="space-y-3">
                  <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">PLAYER PHOTO</label>
                  <input 
                    name="photoFile" 
                    type="file" 
                    accept="image/*"
                    className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-black file:bg-brand-accent/10 file:text-brand-accent hover:file:bg-brand-accent/20 cursor-pointer"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">TEAM</label>
                    <select name="teamId" required className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none">
                      {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">ROLE</label>
                    <select name="role" required className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none">
                      <option value="batsman">BATSMAN</option>
                      <option value="bowler">BOWLER</option>
                      <option value="all-rounder">ALL-ROUNDER</option>
                      <option value="wicket-keeper">WICKET-KEEPER</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-3">
                  <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">BIOGRAPHY</label>
                  <textarea 
                    name="bio" 
                    rows={3} 
                    maxLength={1000}
                    className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all placeholder:text-brand-muted/30 resize-none"
                    placeholder="SHORT DESCRIPTION..."
                  />
                </div>
                <div className="pt-4 flex gap-4">
                  <Button 
                    type="button"
                    onClick={() => setShowPlayerModal(false)}
                    className="flex-1 bg-brand-ink/5 text-white hover:bg-brand-ink/10 py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                  >
                    CANCEL
                  </Button>
                  <Button 
                    type="submit" 
                    disabled={isUploadingPlayer}
                    className="flex-2 brutal-button bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                  >
                    {isUploadingPlayer ? 'ADDING...' : 'ADD PLAYER'}
                  </Button>
                </div>
              </form>
            </div>
          </motion.div>
        </div>
      )}
      {showTeamModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-brand-bg/80 backdrop-blur-xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            className="glass-card p-6 sm:p-10 w-full max-w-2xl rounded-[2.5rem] border border-brand-border shadow-2xl relative max-h-[90vh] overflow-y-auto"
          >
            <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
              <Plus size={80} className="text-brand-accent" />
            </div>

            <div className="relative z-10">
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-2xl font-display font-black uppercase tracking-tight">ADD NEW TEAM</h2>
                <button onClick={() => setShowTeamModal(false)} className="text-brand-muted hover:text-white transition-colors">
                  <X size={24} />
                </button>
              </div>

              <form onSubmit={handleAddTeam} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">TEAM NAME</label>
                    <input 
                      name="name" 
                      required 
                      placeholder="ENTER TEAM NAME"
                      className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all placeholder:text-brand-muted/30"
                    />
                  </div>
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">TEAM LOGO URL</label>
                    <input 
                      name="logoUrl" 
                      placeholder="HTTPS://EXAMPLE.COM/LOGO.PNG"
                      className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all placeholder:text-brand-muted/30"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">OR UPLOAD LOGO</label>
                  <input 
                    type="file" 
                    name="logoFile" 
                    accept="image/*"
                    className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-black file:bg-brand-accent/10 file:text-brand-accent hover:file:bg-brand-accent/20 cursor-pointer"
                  />
                </div>

                {tournament.type === 'group-wise' && (
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">ASSIGN GROUP</label>
                    <select 
                      name="group" 
                      required
                      className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none cursor-pointer"
                    >
                      <option value="">SELECT GROUP</option>
                      {tournament.groups?.map(g => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">PLAYED</label>
                    <input name="played" type="number" defaultValue={0} className="w-full bg-brand-bg border border-brand-border rounded-2xl px-4 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all" />
                  </div>
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">WON</label>
                    <input name="won" type="number" defaultValue={0} className="w-full bg-brand-bg border border-brand-border rounded-2xl px-4 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all" />
                  </div>
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">LOST</label>
                    <input name="lost" type="number" defaultValue={0} className="w-full bg-brand-bg border border-brand-border rounded-2xl px-4 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all" />
                  </div>
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">POINTS</label>
                    <input name="points" type="number" defaultValue={0} className="w-full bg-brand-bg border border-brand-border rounded-2xl px-4 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all" />
                  </div>
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">NRR</label>
                    <input name="nrr" type="number" step="0.001" defaultValue={0} className="w-full bg-brand-bg border border-brand-border rounded-2xl px-4 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all" />
                  </div>
                </div>

                <div className="pt-4 flex gap-4">
                  <Button 
                    type="button"
                    onClick={() => setShowTeamModal(false)}
                    disabled={isUploading}
                    className="flex-1 bg-brand-ink/5 text-white hover:bg-brand-ink/10 py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                  >
                    CANCEL
                  </Button>
                  <Button 
                    type="submit" 
                    disabled={isUploading}
                    className="flex-2 brutal-button bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                  >
                    {isUploading ? 'UPLOADING...' : 'ADD TEAM'}
                  </Button>
                </div>
              </form>
            </div>
          </motion.div>
        </div>
      )}

      {showMatchModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-brand-bg/80 backdrop-blur-xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            className="glass-card p-6 sm:p-10 w-full max-w-2xl rounded-[2.5rem] border border-brand-border shadow-2xl relative max-h-[90vh] overflow-y-auto"
          >
            <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
              <Calendar size={80} className="text-brand-accent" />
            </div>

            <div className="relative z-10">
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-2xl font-display font-black uppercase tracking-tight">SCHEDULE NEW MATCH</h2>
                <button onClick={() => setShowMatchModal(false)} className="text-brand-muted hover:text-white transition-colors">
                  <X size={24} />
                </button>
              </div>

              <form onSubmit={handleScheduleMatch} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">TEAM 1</label>
                    <select 
                      name="team1" 
                      required 
                      defaultValue=""
                      className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none cursor-pointer"
                    >
                      <option value="" disabled>SELECT TEAM 1</option>
                      {teams.map(t => <option key={t.id} value={t.id}>{t.name.toUpperCase()}</option>)}
                    </select>
                  </div>
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">TEAM 2</label>
                    <select 
                      name="team2" 
                      required 
                      defaultValue=""
                      className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none cursor-pointer"
                    >
                      <option value="" disabled>SELECT TEAM 2</option>
                      {teams.map(t => <option key={t.id} value={t.id}>{t.name.toUpperCase()}</option>)}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">VENUE / STADIUM</label>
                    <input 
                      name="venue" 
                      required 
                      placeholder="ENTER STADIUM NAME"
                      className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all placeholder:text-brand-muted/30 uppercase"
                    />
                  </div>
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">DATE & TIME</label>
                    <input 
                      name="date" 
                      type="datetime-local" 
                      required 
                      className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none"
                    />
                  </div>
                  <div className="space-y-3">
                    <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">OVERS FOR THIS MATCH</label>
                    <input 
                      name="overs" 
                      type="number" 
                      defaultValue={tournament.overs}
                      required 
                      className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none"
                    />
                  </div>
                </div>

                <div className="pt-4 flex gap-4">
                  <Button 
                    type="button"
                    onClick={() => setShowMatchModal(false)}
                    className="flex-1 bg-brand-ink/5 text-white hover:bg-brand-ink/10 py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                  >
                    CANCEL
                  </Button>
                  <Button 
                    type="submit" 
                    className="flex-2 brutal-button bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                  >
                    SCHEDULE MATCH
                  </Button>
                </div>
              </form>
            </div>
          </motion.div>
        </div>
      )}

      {editingMatchId && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-brand-bg/80 backdrop-blur-xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            className="glass-card p-10 w-full max-w-2xl rounded-[2.5rem] border border-brand-border shadow-2xl relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
              <Settings size={80} className="text-brand-accent" />
            </div>

            <div className="relative z-10">
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-2xl font-display font-black uppercase tracking-tight">EDIT MATCH DETAILS</h2>
                <button onClick={() => setEditingMatchId(null)} className="text-brand-muted hover:text-white transition-colors">
                  <X size={24} />
                </button>
              </div>

              {(() => {
                const match = matches.find(m => m.id === editingMatchId);
                if (!match) return null;
                return (
                  <form onSubmit={handleUpdateMatchDetails} className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-3">
                        <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">VENUE / STADIUM</label>
                        <input 
                          name="venue" 
                          defaultValue={match.venue} 
                          required 
                          placeholder="ENTER STADIUM NAME"
                          className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all placeholder:text-brand-muted/30 uppercase"
                        />
                      </div>
                      <div className="space-y-3">
                        <label className="block text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest ml-2">DATE & TIME</label>
                        <input 
                          name="date" 
                          type="datetime-local" 
                          defaultValue={format(new Date(match.date), "yyyy-MM-dd'T'HH:mm")}
                          required 
                          className="w-full bg-brand-bg border border-brand-border rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-brand-accent focus:border-transparent transition-all appearance-none"
                        />
                      </div>
                    </div>

                    <div className="pt-4 flex gap-4">
                      <Button 
                        type="button"
                        onClick={() => setEditingMatchId(null)}
                        className="flex-1 bg-brand-ink/5 text-white hover:bg-brand-ink/10 py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                      >
                        CANCEL
                      </Button>
                      <Button 
                        type="submit" 
                        className="flex-2 brutal-button bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                      >
                        SAVE CHANGES
                      </Button>
                    </div>
                  </form>
                );
              })()}
            </div>
          </motion.div>
        </div>
      )}

      {showConfirmModal && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-brand-bg/80 backdrop-blur-xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            className="glass-card p-10 w-full max-w-md rounded-[2.5rem] border border-brand-border shadow-2xl text-center relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
              <Settings size={80} className="text-amber-500" />
            </div>

            <div className="relative z-10">
              <div className="w-20 h-20 bg-amber-500/10 rounded-3xl flex items-center justify-center mx-auto mb-8 border border-amber-500/20">
                <Settings className="text-amber-500" size={40} />
              </div>
              <h2 className="text-2xl font-display font-black uppercase tracking-tight mb-4">CONFIRM CHANGES</h2>
              <p className="text-brand-muted mb-10 font-medium leading-relaxed">Are you sure you want to update the match details? This action will modify the tournament schedule permanently.</p>
              <div className="flex gap-4">
                <Button 
                  onClick={() => setShowConfirmModal(false)}
                  className="flex-1 bg-brand-ink/5 text-white hover:bg-brand-ink/10 py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                >
                  CANCEL
                </Button>
                <Button 
                  onClick={confirmMatchUpdate}
                  className="flex-1 brutal-button bg-amber-500 text-brand-bg hover:bg-white hover:text-brand-bg py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                >
                  CONFIRM
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {showComparison && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-brand-bg/60 backdrop-blur-xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }} 
            animate={{ scale: 1, opacity: 1 }} 
            className="glass-card p-8 w-full max-w-6xl shadow-2xl max-h-[90vh] overflow-y-auto border-brand-border"
          >
            <div className="flex items-center justify-between mb-12">
              <div>
                <h2 className="text-4xl font-display font-black tracking-tight flex items-center gap-4">
                  <Activity className="text-brand-accent" size={40} /> PLAYER COMPARISON
                </h2>
                <p className="text-brand-muted mt-2 font-mono text-xs tracking-widest uppercase">Side-by-side performance analysis</p>
              </div>
              <Button 
                variant="ghost" 
                onClick={() => setShowComparison(false)} 
                className="rounded-2xl w-12 h-12 p-0 flex items-center justify-center bg-brand-ink/5 hover:bg-brand-ink/10 text-brand-muted hover:text-brand-ink transition-all"
              >
                <X size={24} />
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
              {selectedPlayerIds.map(id => {
                const p = players.find(player => player.id === id);
                if (!p) return null;
                const team = teams.find(t => t.id === p.teamId);
                const avg = p.inningsPlayed > 0 ? (p.runs / p.inningsPlayed).toFixed(2) : '0.00';
                const sr = p.ballsFaced > 0 ? ((p.runs / p.ballsFaced) * 100).toFixed(2) : '0.00';
                const econ = p.ballsBowled > 0 ? (p.runsConceded / (p.ballsBowled / 6)).toFixed(2) : '0.00';

                return (
                  <div key={p.id} className="bg-brand-ink/5 rounded-[2.5rem] p-8 border border-brand-border flex flex-col items-center text-center relative group hover:border-brand-accent/30 transition-all">
                    <div className="absolute top-4 right-4">
                      <Button 
                        variant="ghost" 
                        onClick={() => setSelectedPlayerIds(selectedPlayerIds.filter(sid => sid !== p.id))}
                        className="w-8 h-8 p-0 rounded-full bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <X size={14} />
                      </Button>
                    </div>
                    <div className="w-28 h-28 rounded-3xl bg-brand-bg shadow-2xl border-2 border-brand-border overflow-hidden mb-6 relative group-hover:scale-105 transition-transform duration-500">
                      {p.photoUrl ? (
                        <img src={p.photoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-brand-ink/5 text-brand-muted">
                          <Users size={40} />
                        </div>
                      )}
                    </div>
                    <h3 className="text-2xl font-display font-black mb-1 truncate w-full">{p.name}</h3>
                    <div className="text-[10px] font-mono font-bold text-brand-accent uppercase tracking-[0.2em] mb-8">{team?.name}</div>

                    <div className="w-full space-y-4">
                      <div className="bg-brand-bg/50 p-5 rounded-2xl border border-brand-border flex flex-col items-center">
                        <span className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1">RUNS</span>
                        <span className="text-3xl font-display font-black text-brand-ink">{p.runs}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="bg-brand-bg/50 p-4 rounded-2xl border border-brand-border flex flex-col items-center">
                          <span className="text-[8px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1">AVG</span>
                          <span className="text-xl font-display font-black text-brand-ink">{avg}</span>
                        </div>
                        <div className="bg-brand-bg/50 p-4 rounded-2xl border border-brand-border flex flex-col items-center">
                          <span className="text-[8px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1">SR</span>
                          <span className="text-xl font-display font-black text-brand-ink">{sr}</span>
                        </div>
                      </div>
                      <div className="bg-brand-bg/50 p-5 rounded-2xl border border-brand-border flex flex-col items-center">
                        <span className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1">WICKETS</span>
                        <span className="text-3xl font-display font-black text-brand-accent">{p.wickets}</span>
                      </div>
                      <div className="bg-brand-bg/50 p-4 rounded-2xl border border-brand-border flex flex-col items-center">
                        <span className="text-[8px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1">ECONOMY</span>
                        <span className="text-xl font-display font-black text-brand-ink">{econ}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
              {selectedPlayerIds.length < 4 && (
                <div className="border-2 border-dashed border-brand-border rounded-[2.5rem] flex flex-col items-center justify-center p-8 text-brand-muted min-h-[500px] hover:border-brand-accent/30 hover:bg-brand-ink/5 transition-all cursor-pointer" onClick={() => setShowComparison(false)}>
                  <Plus size={48} className="mb-4 opacity-20" />
                  <p className="text-xs font-mono font-bold uppercase tracking-widest opacity-50">Select another player</p>
                </div>
              )}
            </div>

            <div className="mt-16 flex justify-center gap-6">
              <Button 
                variant="ghost" 
                onClick={() => {
                  setSelectedPlayerIds([]);
                  setShowComparison(false);
                }}
                className="px-10 py-4 rounded-2xl font-black uppercase tracking-widest text-xs text-red-500 hover:bg-red-500/10 transition-all"
              >
                CLEAR SELECTION
              </Button>
              <Button 
                onClick={() => setShowComparison(false)}
                className="brutal-button px-12 py-4 bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg"
              >
                CLOSE COMPARISON
              </Button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Bio Edit Modal (for Stats Table) */}
      {editingBioPlayerId && !viewingPlayerId && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-brand-bg/90 backdrop-blur-xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            className="glass-card p-6 sm:p-10 w-full max-w-lg rounded-[2.5rem] border border-brand-border shadow-2xl"
          >
            <div className="flex items-center justify-between mb-8">
              <h3 className="text-xl sm:text-2xl font-display font-black uppercase tracking-tight">EDIT PLAYER BIO</h3>
              <button onClick={() => setEditingBioPlayerId(null)} className="text-brand-muted hover:text-white transition-colors">
                <X size={24} />
              </button>
            </div>
            
            <div className="space-y-6">
              <div className="flex items-center gap-4 p-4 bg-brand-ink/5 rounded-2xl border border-brand-border">
                <div className="w-12 h-12 rounded-xl bg-brand-bg border border-brand-border overflow-hidden flex-shrink-0">
                  {players.find(p => p.id === editingBioPlayerId)?.photoUrl ? (
                    <img src={players.find(p => p.id === editingBioPlayerId)?.photoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-brand-muted">
                      <Users size={20} />
                    </div>
                  )}
                </div>
                <div>
                  <div className="font-display font-black text-lg">{players.find(p => p.id === editingBioPlayerId)?.name}</div>
                  <div className="text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">{players.find(p => p.id === editingBioPlayerId)?.role}</div>
                </div>
              </div>

              <textarea 
                value={tempBio}
                onChange={(e) => setTempBio(e.target.value)}
                placeholder="WRITE PLAYER BIO..."
                className="w-full h-48 bg-brand-bg/50 border border-brand-border rounded-2xl p-4 text-xs sm:text-sm font-mono focus:border-brand-accent outline-none transition-all resize-none"
              />

              <div className="flex gap-4">
                <Button 
                  onClick={async () => {
                    await handleUpdatePlayerBio(editingBioPlayerId, tempBio);
                    setEditingBioPlayerId(null);
                  }}
                  className="brutal-button flex-1 bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg py-4 text-xs font-black uppercase tracking-widest"
                >
                  SAVE CHANGES
                </Button>
                <Button 
                  onClick={() => setEditingBioPlayerId(null)}
                  className="brutal-button flex-1 bg-brand-ink/10 text-brand-muted hover:bg-brand-ink/20 py-4 text-xs font-black uppercase tracking-widest"
                >
                  CANCEL
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Player Detail Modal */}
      {viewingPlayerId && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-brand-bg/90 backdrop-blur-2xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            className="glass-card p-6 sm:p-12 w-full max-w-2xl rounded-[3rem] border border-brand-border shadow-2xl relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
              <Users size={200} className="text-brand-accent" />
            </div>

            <button 
              onClick={() => setViewingPlayerId(null)} 
              className="absolute top-6 right-6 sm:top-10 sm:right-10 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-brand-ink/5 flex items-center justify-center text-brand-muted hover:text-white hover:bg-brand-ink/10 transition-all z-20"
            >
              <X size={20} className="sm:size-6" />
            </button>

            {(() => {
              const p = players.find(player => player.id === viewingPlayerId);
              if (!p) return null;
              const team = teams.find(t => t.id === p.teamId);
              const avg = p.inningsPlayed > 0 ? (p.runs / p.inningsPlayed).toFixed(2) : '0.00';
              const sr = p.ballsFaced > 0 ? ((p.runs / p.ballsFaced) * 100).toFixed(2) : '0.00';
              const econ = p.ballsBowled > 0 ? ((p.runsConceded / (p.ballsBowled / 6))).toFixed(2) : '0.00';

              return (
                <div className="relative z-10 flex flex-col items-center text-center">
                  <div className="w-24 h-24 sm:w-40 sm:h-40 rounded-[2.5rem] bg-brand-bg shadow-2xl border-2 sm:border-4 border-brand-border overflow-hidden mb-6 sm:mb-10 relative">
                    {p.photoUrl ? (
                      <img src={p.photoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-brand-ink/5 text-brand-muted">
                        <Users size={40} className="sm:size-16" />
                      </div>
                    )}
                  </div>

                  <h2 className="text-2xl sm:text-5xl font-display font-black mb-1 sm:mb-2 uppercase tracking-tight">{p.name}</h2>
                  <div className="flex items-center gap-2 sm:gap-4 mb-8 sm:mb-12">
                    <Badge className="bg-brand-accent/10 text-brand-accent border-brand-accent/20 uppercase tracking-widest font-black text-[8px] sm:text-xs px-2 sm:px-4 py-1 sm:py-2">
                      {p.role}
                    </Badge>
                    <div className="text-[10px] sm:text-sm font-mono font-bold text-brand-muted uppercase tracking-[0.2em]">
                      {team?.name}
                    </div>
                  </div>

                  <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-6">
                    <div className="bg-brand-bg/50 p-4 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-brand-border flex flex-col items-center group hover:border-brand-accent/30 transition-all">
                      <span className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1 sm:mb-2">RUNS</span>
                      <span className="text-2xl sm:text-4xl font-display font-black text-brand-ink">{p.runs}</span>
                    </div>
                    <div className="bg-brand-bg/50 p-4 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-brand-border flex flex-col items-center group hover:border-brand-accent/30 transition-all">
                      <span className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1 sm:mb-2">AVG</span>
                      <span className="text-2xl sm:text-4xl font-display font-black text-brand-ink">{avg}</span>
                    </div>
                    <div className="bg-brand-bg/50 p-4 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-brand-border flex flex-col items-center group hover:border-brand-accent/30 transition-all">
                      <span className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1 sm:mb-2">WICKETS</span>
                      <span className="text-2xl sm:text-4xl font-display font-black text-brand-accent">{p.wickets}</span>
                    </div>
                    <div className="bg-brand-bg/50 p-4 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-brand-border flex flex-col items-center group hover:border-brand-accent/30 transition-all">
                      <span className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1 sm:mb-2">ECON</span>
                      <span className="text-2xl sm:text-4xl font-display font-black text-brand-ink">{econ}</span>
                    </div>
                  </div>

                  <div className="mt-8 sm:mt-12 w-full grid grid-cols-2 gap-4 sm:gap-6">
                    <div className="flex flex-col items-center p-4 sm:p-6 bg-brand-ink/5 rounded-2xl border border-brand-border">
                      <span className="text-[7px] sm:text-[9px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1">STRIKE RATE</span>
                      <span className="text-lg sm:text-2xl font-display font-black">{sr}</span>
                    </div>
                    <div className="flex flex-col items-center p-4 sm:p-6 bg-brand-ink/5 rounded-2xl border border-brand-border">
                      <span className="text-[7px] sm:text-[9px] font-mono font-bold text-brand-muted uppercase tracking-widest mb-1">INNINGS</span>
                      <span className="text-lg sm:text-2xl font-display font-black">{p.inningsPlayed}</span>
                    </div>
                  </div>

                  {/* Bio Section */}
                  <div className="mt-8 sm:mt-12 w-full text-left">
                    <div className="flex items-center justify-between mb-4">
                      <h4 className="text-[10px] sm:text-xs font-mono font-bold text-brand-muted uppercase tracking-[0.2em]">PLAYER BIOGRAPHY</h4>
                      {isOrganizer && !editingBioPlayerId && (
                        <button 
                          onClick={() => {
                            setEditingBioPlayerId(p.id);
                            setTempBio(p.bio || '');
                          }}
                          className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-accent hover:text-white transition-colors uppercase tracking-widest flex items-center gap-1"
                        >
                          <Settings size={10} className="sm:size-3" /> EDIT
                        </button>
                      )}
                    </div>
                    
                    {editingBioPlayerId === p.id ? (
                      <div className="space-y-4">
                        <textarea 
                          value={tempBio}
                          onChange={(e) => setTempBio(e.target.value)}
                          placeholder="WRITE PLAYER BIO..."
                          className="w-full h-32 bg-brand-bg/50 border border-brand-border rounded-2xl p-4 text-xs sm:text-sm font-mono focus:border-brand-accent outline-none transition-all resize-none"
                        />
                        <div className="flex gap-3">
                          <Button 
                            onClick={async () => {
                              await handleUpdatePlayerBio(p.id, tempBio);
                              setEditingBioPlayerId(null);
                            }}
                            className="brutal-button flex-1 bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg py-3 text-[10px] font-black uppercase tracking-widest"
                          >
                            SAVE BIOGRAPHY
                          </Button>
                          <Button 
                            onClick={() => setEditingBioPlayerId(null)}
                            className="brutal-button flex-1 bg-brand-ink/10 text-brand-muted hover:bg-brand-ink/20 py-3 text-[10px] font-black uppercase tracking-widest"
                          >
                            CANCEL
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="glass-card p-4 sm:p-6 bg-brand-ink/5 border-brand-border/50 italic text-xs sm:text-sm text-brand-muted leading-relaxed">
                        {p.bio || "No biography available for this player."}
                      </div>
                    )}
                  </div>

                  <Button 
                    onClick={() => setViewingPlayerId(null)}
                    className="mt-10 sm:mt-16 brutal-button w-full sm:w-auto px-16 py-4 sm:py-6 bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg text-xs sm:text-lg font-black uppercase tracking-widest"
                  >
                    CLOSE PROFILE
                  </Button>
                </div>
              );
            })()}
          </motion.div>
        </div>
      )}

      {/* Squad Modal */}
      {selectedSquadTeamId && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-brand-bg/80 backdrop-blur-xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            className="glass-card p-6 sm:p-10 w-full max-w-4xl rounded-[2.5rem] border border-brand-border shadow-2xl relative max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 sm:w-16 sm:h-16 bg-brand-bg rounded-xl sm:rounded-2xl flex items-center justify-center text-brand-muted overflow-hidden border border-brand-border shadow-xl">
                  {teams.find(t => t.id === selectedSquadTeamId)?.logoUrl ? (
                    <img src={teams.find(t => t.id === selectedSquadTeamId)?.logoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <Users size={24} />
                  )}
                </div>
                <div>
                  <h2 className="text-xl sm:text-3xl font-display font-black uppercase tracking-tight">{teams.find(t => t.id === selectedSquadTeamId)?.name} SQUAD</h2>
                  <p className="text-[10px] sm:text-xs font-mono font-bold text-brand-muted uppercase tracking-widest">{players.filter(p => p.teamId === selectedSquadTeamId).length} PLAYERS</p>
                </div>
              </div>
              <button onClick={() => setSelectedSquadTeamId(null)} className="text-brand-muted hover:text-white transition-colors">
                <X size={24} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {players.filter(p => p.teamId === selectedSquadTeamId).length === 0 ? (
                <div className="col-span-full py-20 text-center text-brand-muted font-mono font-bold uppercase tracking-widest opacity-50">
                  No players added to this team yet
                </div>
              ) : (
                players.filter(p => p.teamId === selectedSquadTeamId).map(player => (
                  <div 
                    key={player.id} 
                    onClick={() => setViewingPlayerId(player.id)}
                    className="glass-card p-4 flex items-center gap-4 group hover:border-brand-accent/30 transition-all cursor-pointer"
                  >
                    <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl bg-brand-bg border border-brand-border overflow-hidden flex-shrink-0 shadow-lg">
                      {player.photoUrl ? (
                        <img src={player.photoUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-brand-ink/5 text-brand-muted">
                          <Users size={20} />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-display font-black text-sm sm:text-base truncate group-hover:text-brand-accent transition-colors">{player.name}</h4>
                      <div className="text-[8px] sm:text-[10px] font-mono font-bold text-brand-muted uppercase tracking-widest">{player.role}</div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-10 flex justify-center">
              <Button 
                onClick={() => setSelectedSquadTeamId(null)}
                className="brutal-button px-12 py-4 bg-brand-accent text-brand-bg hover:bg-white hover:text-brand-bg"
              >
                CLOSE SQUAD
              </Button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-brand-bg/80 backdrop-blur-xl">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            className="glass-card p-10 w-full max-w-md rounded-[2.5rem] border border-red-500/20 shadow-2xl text-center relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
              <Trash2 size={80} className="text-red-500" />
            </div>

            <div className="relative z-10">
              <div className="w-20 h-20 bg-red-500/10 rounded-3xl flex items-center justify-center mx-auto mb-8 border border-red-500/20">
                <Trash2 className="text-red-500" size={40} />
              </div>
              <h2 className="text-2xl font-display font-black uppercase tracking-tight mb-4">DELETE TOURNAMENT?</h2>
              <p className="text-brand-muted mb-10 font-medium leading-relaxed">
                This action is <span className="text-red-500 font-bold">PERMANENT</span>. All matches, teams, players, and commentary associated with this tournament will be deleted forever.
              </p>
              <div className="flex gap-4">
                <Button 
                  onClick={() => setShowDeleteModal(false)}
                  className="flex-1 bg-brand-ink/5 text-white hover:bg-brand-ink/10 py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                >
                  CANCEL
                </Button>
                <Button 
                  onClick={deleteTournament}
                  disabled={loading}
                  className="flex-1 brutal-button bg-red-500 text-brand-bg hover:bg-white hover:text-brand-bg py-5 rounded-2xl text-xs font-black tracking-widest transition-all"
                >
                  {loading ? <Loader2 className="animate-spin mx-auto" size={20} /> : 'DELETE ALL'}
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
