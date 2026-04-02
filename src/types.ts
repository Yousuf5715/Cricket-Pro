export interface Tournament {
  id: string;
  name: string;
  organizerId: string;
  coOrganizers?: string[];
  startDate: string;
  endDate: string;
  location: string;
  status: 'upcoming' | 'ongoing' | 'completed';
  overs: number;
  type?: 'league' | 'group-wise';
  groups?: string[];
}

export interface Team {
  id: string;
  name: string;
  tournamentId: string;
  logoUrl?: string;
  played: number;
  won: number;
  lost: number;
  points: number;
  nrr: number;
  runsScored: number;
  runsConceded: number;
  ballsFaced: number;
  ballsBowled: number;
  group?: string;
}

export interface Match {
  id: string;
  tournamentId: string;
  team1Id: string;
  team2Id: string;
  date: string;
  venue: string;
  status: 'scheduled' | 'live' | 'completed';
  tossWinner?: string;
  tossDecision?: 'bat' | 'bowl';
  currentInnings?: number;
  score1?: Score;
  score2?: Score;
  strikerId?: string;
  nonStrikerId?: string;
  currentBowlerId?: string;
  result?: string;
  summary?: string;
  highlightsUrl?: string;
  overs?: number;
  playersInInnings1?: string[];
  playersInInnings2?: string[];
  isFinal?: boolean;
}

export interface Score {
  runs: number;
  wickets: number;
  overs: number;
  balls: number;
}

export interface Player {
  id: string;
  name: string;
  teamId: string;
  tournamentId: string;
  role: 'batsman' | 'bowler' | 'all-rounder' | 'wicket-keeper';
  runs: number;
  wickets: number;
  photoUrl?: string;
  inningsPlayed: number;
  ballsFaced: number;
  runsConceded: number;
  ballsBowled: number;
  bio?: string;
}

export interface Commentary {
  id: string;
  over: number;
  ball: number;
  runs: number;
  isWicket: boolean;
  wicketType?: string;
  extras: number;
  extraType?: string;
  comment: string;
  timestamp: any;
}

export interface UserProfile {
  id: string;
  email: string;
  role: 'superadmin' | 'admin' | 'user';
  displayName?: string;
  photoUrl?: string;
}
