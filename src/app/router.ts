import { createRouter, createWebHistory } from 'vue-router'
import TodayView from './views/TodayView.vue'
import SessionView from './views/SessionView.vue'
import WordsView from './views/WordsView.vue'
import WordEditView from './views/WordEditView.vue'
import PracticeView from './views/PracticeView.vue'
import StatsView from './views/StatsView.vue'
import SettingsView from './views/SettingsView.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: TodayView },
    { path: '/session', component: SessionView },
    { path: '/words', component: WordsView },
    { path: '/words/new', component: WordEditView },
    { path: '/words/:id/edit', component: WordEditView },
    { path: '/practice', component: PracticeView },
    { path: '/stats', component: StatsView },
    { path: '/settings', component: SettingsView },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
