import { createRouter, createWebHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'
import WordsView from './views/WordsView.vue'
import WordEditView from './views/WordEditView.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: HomeView },
    { path: '/words', component: WordsView },
    { path: '/words/new', component: WordEditView },
    { path: '/words/:id/edit', component: WordEditView },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
