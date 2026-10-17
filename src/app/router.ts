import { createRouter, createWebHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'
import WordsView from './views/WordsView.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: HomeView },
    { path: '/words', component: WordsView },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
