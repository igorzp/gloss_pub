<template>
  <nav class="nav">
    <RouterLink to="/" exact-active-class="active">Today</RouterLink>
    <RouterLink to="/words" active-class="active">Words</RouterLink>
  </nav>
</template>

<style scoped>
.nav {
  display: flex;
  gap: 8px;
  max-width: 640px;
  margin: 0 auto;
  padding: 8px 16px;
  border-bottom: 1px solid #e5e5ea;
}
.nav a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 12px;
  color: #3c3c43;
  text-decoration: none;
  border-radius: 8px;
}
.nav a.active {
  background: #e8f0fe;
  color: #0a58ca;
  font-weight: 600;
}
</style>
