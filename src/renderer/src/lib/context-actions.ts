/** Pure context action selection so menus stay consistent across views. */

export function watchedActionLabel(isWatched: boolean): string {
  return isWatched ? 'Mark unwatched' : 'Mark watched'
}

export function solvedActionLabel(isSolved: boolean): string {
  return isSolved ? 'Mark unsolved' : 'Mark solved'
}

export type ProblemContextAction =
  | 'openProblem'
  | 'watchTutorial'
  | 'openTutorial'
  | 'copyProblemTitle'
  | 'copyProblemUrl'
  | 'copyTutorialUrl'
  | 'toggleSolved'
  | 'editProblem'
  | 'manageTutorials'
  | 'manageCategories'
  | 'removeFromCategory'
  | 'deleteProblem'

export interface ProblemContextInput {
  hasProblemUrl: boolean
  hasTutorial: boolean
  inSelectedCategory: boolean
}

/** Only actions that apply to this problem and location are returned. */
export function problemContextActions(input: ProblemContextInput): ProblemContextAction[] {
  const actions: ProblemContextAction[] = ['copyProblemTitle']
  if (input.hasProblemUrl) {
    actions.unshift('openProblem')
    actions.push('copyProblemUrl')
  }
  if (input.hasTutorial) {
    actions.splice(input.hasProblemUrl ? 1 : 0, 0, 'watchTutorial', 'openTutorial')
    actions.push('copyTutorialUrl')
  }
  actions.push('toggleSolved', 'editProblem', 'manageTutorials', 'manageCategories')
  if (input.inSelectedCategory) actions.push('removeFromCategory')
  actions.push('deleteProblem')
  return actions
}

export type VideoContextAction =
  | 'playVideo'
  | 'openOnYouTube'
  | 'copyVideoUrl'
  | 'copyVideoTitle'
  | 'toggleWatched'
  | 'openProblem'
  | 'copyProblemUrl'
  | 'toggleSolved'

export interface VideoContextInput {
  hasVideo: boolean
  hasProblem: boolean
  hasProblemUrl: boolean
}

/** Standalone conceptual videos never show coding problem actions. */
export function videoContextActions(input: VideoContextInput): VideoContextAction[] {
  const actions: VideoContextAction[] = []
  if (input.hasVideo) {
    actions.push('playVideo', 'openOnYouTube', 'copyVideoUrl', 'copyVideoTitle')
  }
  actions.push('toggleWatched')
  if (input.hasProblem) {
    actions.push('toggleSolved')
    if (input.hasProblemUrl) actions.push('openProblem', 'copyProblemUrl')
  }
  return actions
}

export type PlaylistContextAction =
  | 'openPlaylist'
  | 'continueLearning'
  | 'openOnYouTube'
  | 'copyPlaylistUrl'
  | 'copyPlaylistName'
  | 'resync'
  | 'importProblems'
  | 'deleteLocalData'

export function playlistContextActions(hasEntries: boolean): PlaylistContextAction[] {
  const actions: PlaylistContextAction[] = []
  if (hasEntries) actions.push('openPlaylist', 'continueLearning')
  else actions.push('openPlaylist')
  actions.push(
    'openOnYouTube',
    'copyPlaylistUrl',
    'copyPlaylistName',
    'resync',
    'importProblems',
    'deleteLocalData'
  )
  return actions
}

export type CategoryContextAction =
  | 'openCategory'
  | 'addProblem'
  | 'importPlaylist'
  | 'renameCategory'
  | 'copyCategoryName'
  | 'deleteCategory'

export function categoryContextActions(): CategoryContextAction[] {
  return [
    'openCategory',
    'addProblem',
    'importPlaylist',
    'renameCategory',
    'copyCategoryName',
    'deleteCategory'
  ]
}
