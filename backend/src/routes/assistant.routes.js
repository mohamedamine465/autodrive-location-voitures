const express = require('express');
const assistantController = require('../controllers/assistant.controller');
const {
  authenticate,
  optionalAuthenticate,
} = require('../middlewares/auth.middleware');

const router = express.Router();

router.post('/prompt', optionalAuthenticate, assistantController.handlePrompt);
router.post('/confirm', authenticate, assistantController.handleConfirm);
router.post('/cancel', authenticate, assistantController.handleCancel);
router.get('/history', authenticate, assistantController.handleHistory);

module.exports = router;
