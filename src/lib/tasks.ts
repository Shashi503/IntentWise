import type { KanbanTask, TaskCategory, TaskStatus } from "../types";

import { data, saveData } from "./journal";

type StoredTasks = { categories: TaskCategory[]; tasks: KanbanTask[] };
const read = (): StoredTasks => {
  const { categories, tasks } = data();
  return { categories, tasks };
};
const write = (value: StoredTasks) => saveData(value);

export function moveTask(value: StoredTasks, id: string, status: TaskStatus) {
  const task = value.tasks.find(item => item.id === id);
  if (task) {
    task.status = status;
    task.completedAt = status === "done" ? new Date().toISOString() : null;
  }
}

export const tasksStore = {
  list: () => read(),
  addCategory(name: string) { const value = read(); value.categories.push({ id: crypto.randomUUID(), name: name.trim() }); write(value); return value; },
  renameCategory(id: string, name: string) { const value = read(); const category = value.categories.find(item => item.id === id); if (category && name.trim()) category.name = name.trim(); write(value); return value; },
  removeCategory(id: string) { const value = read(); value.categories = value.categories.filter(category => category.id !== id); value.tasks = value.tasks.filter(task => task.categoryId !== id); write(value); return value; },
  addTask(categoryId: string, title: string) { const value = read(); if (!value.categories.some(c => c.id === categoryId)) throw new Error("That category was removed on another device."); value.tasks.push({ id: crypto.randomUUID(), categoryId, title: title.trim(), status: "todo", createdAt: new Date().toISOString(), completedAt: null }); write(value); return value; },
  renameTask(id: string, title: string) { const value = read(); const task = value.tasks.find(item => item.id === id); if (task && title.trim()) task.title = title.trim(); write(value); return value; },
  removeTask(id: string) { const value = read(); value.tasks = value.tasks.filter(task => task.id !== id); write(value); return value; },
  setStatus(id: string, status: TaskStatus) {
    const value = read();
    moveTask(value, id, status);
    write(value);
    return value;
  }
};
